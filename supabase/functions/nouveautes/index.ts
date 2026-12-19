// Envoie une notification pour chaque nouveauté de l'appli pas encore envoyée (appelée toutes les 5 min par la base).
// Destinataires : les comptes actifs dont le rôle est dans « roles » (pas le patron, c'est lui qui fait les changements).
import webpush from "npm:web-push@3.6.7";
import { admin, cors, json } from "../_shared/commun.ts";

const SUJET_VAPID = "https://francebumpersite-svg.github.io/phares-france-bumper/";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const sb = admin();
    const { data: conf } = await sb.from("config_interne").select("sync_secret, vapid_public, vapid_private").eq("id", 1).single();
    if (!conf?.sync_secret || req.headers.get("x-sync-secret") !== conf.sync_secret) return json({ erreur: "Refusé" }, 403);

    const { data: liste } = await sb.from("nouveautes").select("*").is("envoyee_le", null).order("cree_le");
    let envoyees = 0;
    for (const n of liste ?? []) {
      // On marque d'abord : jamais deux fois la même notification
      await sb.from("nouveautes").update({ envoyee_le: new Date().toISOString() }).eq("id", n.id);
      if (!conf.vapid_public || !conf.vapid_private) continue;
      const { data: profils } = await sb.from("profils").select("id, est_patron").in("role", n.roles ?? ["chine"]).eq("actif", true);
      const ids = (profils ?? []).filter((p) => !p.est_patron).map((p) => p.id);
      if (!ids.length) continue;
      const { data: abos } = await sb.from("push_abonnements").select("id, endpoint, p256dh, auth").in("user_id", ids);
      const premiereLigne = String(n.texte).split("\n").find((l) => l.trim()) ?? "";
      const message = { titre: `🆕 ${n.titre}`, corps: `${premiereLigne.slice(0, 150)}\nAppuie pour voir comment l'utiliser.`, url: "./", onglet: "nouveautes", tag: `nouveaute-${n.id}` };
      for (const ab of abos ?? []) {
        try {
          const det = webpush.generateRequestDetails(
            { endpoint: ab.endpoint, keys: { p256dh: ab.p256dh, auth: ab.auth } },
            JSON.stringify(message),
            { TTL: 3 * 24 * 3600, urgency: "normal", vapidDetails: { subject: SUJET_VAPID, publicKey: conf.vapid_public, privateKey: conf.vapid_private } },
          );
          const r = await fetch(det.endpoint, { method: det.method, headers: det.headers as Record<string, string>, body: det.body });
          if (r.status === 404 || r.status === 410) await sb.from("push_abonnements").delete().eq("id", ab.id);
          else if (r.ok) envoyees++;
          else console.error("push", r.status, await r.text());
        } catch (err) {
          console.error("push", err);
        }
      }
    }
    return json({ ok: true, nouveautes: (liste ?? []).length, envoyees });
  } catch (e) {
    return json({ erreur: (e as Error).message }, 500);
  }
});
