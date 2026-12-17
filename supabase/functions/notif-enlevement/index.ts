// Notification au patron quand un enlèvement (VSI, Chimirec…) est enregistré dans l'onglet « Enlèvement pare-choc ».
// Appelée par l'appli juste après l'enregistrement. N'écrit rien, à part le nettoyage des abonnements expirés.
import webpush from "npm:web-push@3.6.7";
import { admin, appelant, cors, json } from "../_shared/commun.ts";

const SUJET_VAPID = "https://francebumpersite-svg.github.io/phares-france-bumper/";
const PIECES: [string, string, string][] = [
  ["pare_chocs", "pare-choc", "pare-chocs"],
  ["phares", "phare", "phares"],
  ["capots", "capot", "capots"],
  ["ailes", "aile", "ailes"],
];

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const sb = admin();
    const moi = await appelant(req, sb);
    if (!moi || !["admin", "vendeur"].includes(moi.role)) return json({ erreur: "Accès refusé" }, 403);
    const { id } = await req.json().catch(() => ({ id: null }));
    if (!id) return json({ erreur: "Enlèvement manquant" }, 400);

    const { data: e } = await sb.from("enlevements").select("*").eq("id", id).maybeSingle();
    if (!e) return json({ erreur: "Enlèvement introuvable" }, 404);
    // Seulement pour l'enlèvement qu'on vient soi-même d'enregistrer (pas de renvoi plus tard)
    if (e.par !== moi.id || Date.now() - new Date(e.cree_le).getTime() > 10 * 60 * 1000) return json({ ok: true, ignore: true });
    // Le patron n'a pas besoin d'être prévenu de ce qu'il note lui-même
    if (moi.est_patron) return json({ ok: true, ignore: "patron" });

    const qtes = PIECES.filter(([k]) => Number(e[k]) > 0).map(([k, un, plusieurs]) => `${e[k]} ${Number(e[k]) > 1 ? plusieurs : un}`).join(" · ") || "aucune pièce";
    const [a, m, j] = String(e.date).split("-");
    const heure = e.heure ? ` à ${String(e.heure).slice(0, 5).replace(":", "h")}` : "";
    const message = {
      titre: `Enlèvement ${e.fournisseur} · ${moi.nom}`,
      corps: `${qtes}\nLe ${j}/${m}/${a}${heure}${e.note ? `\n${e.note}` : ""}`,
      url: "./",
      onglet: "enlevements",
      tag: `enlevement-${e.id}`,
    };

    const { data: c } = await sb.from("config_interne").select("vapid_public, vapid_private").eq("id", 1).single();
    if (!c?.vapid_public || !c?.vapid_private) return json({ ok: true, envoyees: 0, info: "notifications pas encore activées" });
    const { data: patrons } = await sb.from("profils").select("id").eq("est_patron", true).eq("actif", true);
    const ids = (patrons ?? []).map((p) => p.id);
    if (!ids.length) return json({ ok: true, envoyees: 0 });
    const { data: abos } = await sb.from("push_abonnements").select("id, endpoint, p256dh, auth").in("user_id", ids);

    let ok = 0;
    for (const ab of abos ?? []) {
      try {
        const det = webpush.generateRequestDetails(
          { endpoint: ab.endpoint, keys: { p256dh: ab.p256dh, auth: ab.auth } },
          JSON.stringify(message),
          { TTL: 24 * 3600, urgency: "high", vapidDetails: { subject: SUJET_VAPID, publicKey: c.vapid_public, privateKey: c.vapid_private } },
        );
        const r = await fetch(det.endpoint, { method: det.method, headers: det.headers as Record<string, string>, body: det.body });
        if (r.status === 404 || r.status === 410) await sb.from("push_abonnements").delete().eq("id", ab.id);
        else if (r.ok) ok++;
        else console.error("push", r.status, await r.text());
      } catch (err) {
        console.error("push", err);
      }
    }
    return json({ ok: true, envoyees: ok });
  } catch (e) {
    return json({ erreur: (e as Error).message }, 500);
  }
});
