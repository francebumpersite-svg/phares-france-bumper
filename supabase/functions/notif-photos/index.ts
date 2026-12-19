// Dropshipping › Photos à prendre : notifications.
// - action "cle"      : clé publique pour abonner le téléphone (patron ou Moussa)
// - action "nouvelle" : le patron vient de créer une demande → on prévient Moussa (rôle chine)
// - action "faite"    : Moussa a mis ses photos → on prévient le patron
// N'écrit rien, à part le nettoyage des abonnements expirés.
import webpush from "npm:web-push@3.6.7";
import { admin, appelant, cors, json } from "../_shared/commun.ts";

const SUJET_VAPID = "https://francebumpersite-svg.github.io/phares-france-bumper/";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const sb = admin();
    const moi = await appelant(req, sb);
    if (!moi || !["admin", "chine"].includes(moi.role)) return json({ erreur: "Accès refusé" }, 403);
    const corps = await req.json().catch(() => ({}));
    const action = corps.action;
    const ids0: string[] = Array.isArray(corps.ids) ? corps.ids : corps.id ? [corps.id] : [];
    const id = ids0[0];

    const { data: c } = await sb.from("config_interne").select("vapid_public, vapid_private").eq("id", 1).single();
    if (action === "cle") {
      if (!c?.vapid_public) return json({ erreur: "Notifications pas encore activées par le patron" }, 400);
      return json({ cle: c.vapid_public });
    }
    if (!id || !["nouvelle", "faite", "site"].includes(action)) return json({ erreur: "Demande manquante" }, 400);
    if (action === "nouvelle" && moi.role !== "admin") return json({ erreur: "Accès refusé" }, 403);
    if ((action === "faite" || action === "site") && moi.role !== "chine") return json({ ok: true, ignore: true });

    const { data: dems } = await sb.from("demandes_photos").select("*").in("id", ids0.slice(0, 50));
    const dem = (dems ?? []).find((x) => x.id === id) ?? (dems ?? [])[0];
    if (!dem) return json({ erreur: "Demande introuvable" }, 404);
    const nom = (x: Record<string, string>) => [[x.marque, x.modele].filter(Boolean).join(" "), x.type_eclairage, x.cote === "gauche" ? "Gauche" : x.cote === "droit" ? "Droit" : ""].filter(Boolean).join(" · ") || x.vehicule || "Phare";
    if (!c?.vapid_public || !c?.vapid_private) return json({ ok: true, envoyees: 0, info: "notifications pas encore activées" });

    const titre = nom(dem);
    let ids: string[] = [];
    let message: Record<string, unknown>;
    if (action === "nouvelle") {
      const { data: p } = await sb.from("profils").select("id").eq("role", "chine").eq("actif", true);
      ids = (p ?? []).map((x) => x.id);
      const n = (dems ?? []).length;
      message = {
        titre: n > 1 ? `📸 ${n} phares à prendre en photo` : "📸 Photos à prendre",
        corps: n > 1 ? (dems ?? []).map(nom).slice(0, 6).join("\n") : `${titre}${dem.ref ? `\nRéf. ${dem.ref}` : ""}`,
        url: "./",
        onglet: "photos",
        tag: n > 1 ? `photos-lot-${dem.id}` : `photos-${dem.id}`,
      };
    } else {
      const { data: p } = await sb.from("profils").select("id").eq("est_patron", true).eq("actif", true);
      ids = (p ?? []).map((x) => x.id);
      const nSite = (dem.photos_site ?? []).length;
      const n = (dem.photos_chine ?? []).length;
      message = {
        titre:
          action === "site"
            ? `✨ ${moi.nom || "Moussa"} : ${nSite} photo${nSite > 1 ? "s" : ""} pour le site`
            : `📸 ${moi.nom || "Moussa"} a mis ${n + nSite} photo${n + nSite > 1 ? "s" : ""}${nSite ? ` (dont ${nSite} pour le site)` : ""}`,
        corps: `${titre}${dem.note_chine ? `\n${dem.note_chine}` : ""}`,
        url: "./",
        onglet: "photos",
        tag: `photos-${dem.id}`,
      };
    }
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
