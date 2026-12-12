// Indicateurs des pare-chocs pour l'onglet « Commande pare-chocs », en LECTURE SEULE de Shopify :
// - rupture : la fiche est à 0 en stock ;
// - rupture totale : plus aucune fiche du même modèle (même voiture, même avant/arrière, neuf ou occasion) n'a de stock ;
// - best-seller : les 20 modèles les plus vendus en ligne sur les 12 derniers mois (les ventes au comptoir ne sont pas des commandes Shopify).
// N'écrit jamais rien dans Shopify : uniquement des requêtes GraphQL "query".
import { admin, appelant, cors, json } from "../_shared/commun.ts";

const VERSION_API = "2025-10";
const NB_BEST = 20;
const FRAIS_MS = 6 * 3600 * 1000; // recalcul au plus toutes les 6 heures
const BUDGET_MS = 35 * 1000; // chaque appel travaille ~35 s puis l'appli relance la suite

async function jetonShopify(boutique: string) {
  const r = await fetch(`https://${boutique}.myshopify.com/admin/oauth/access_token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "client_credentials",
      client_id: Deno.env.get("SHOPIFY_CLIENT_ID") ?? "",
      client_secret: Deno.env.get("SHOPIFY_CLIENT_SECRET") ?? "",
    }),
  });
  if (!r.ok) throw new Error(`Connexion à Shopify refusée (${r.status}).`);
  return (await r.json()).access_token as string;
}

function client(boutique: string, jeton: string) {
  return async (query: string, variables: Record<string, unknown>) => {
    if (/^\s*mutation/i.test(query)) throw new Error("Écriture interdite");
    for (let essai = 0; essai < 4; essai++) {
      const r = await fetch(`https://${boutique}.myshopify.com/admin/api/${VERSION_API}/graphql.json`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": jeton },
        body: JSON.stringify({ query, variables }),
      });
      const d = await r.json();
      if (d.errors) {
        const msg = JSON.stringify(d.errors);
        if (/THROTTLED/i.test(msg)) {
          await new Promise((ok) => setTimeout(ok, 1500 * (essai + 1)));
          continue;
        }
        throw new Error(msg);
      }
      return d.data;
    }
    throw new Error("Shopify trop sollicité, réessaie dans quelques minutes");
  };
}

const Q_PRODUITS = `query($q: String, $after: String) {
  products(first: 100, query: $q, after: $after) {
    pageInfo { hasNextPage endCursor }
    nodes { id title vendor productType totalInventory annee: metafield(namespace: "custom", key: "ann_e") { value } }
  }
}`;
const Q_COMMANDES = `query($q: String, $after: String) {
  orders(first: 100, query: $q, after: $after, sortKey: CREATED_AT) {
    pageInfo { hasNextPage endCursor }
    nodes { cancelledAt lineItems(first: 50) { nodes { quantity product { id } } } }
  }
}`;

const idCourt = (gid: string) => gid.split("/").pop() ?? gid;
const norm = (t: string) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[’']/g, " ").replace(/\s+/g, " ").trim();

function positionDe(titre: string, type: string) {
  const t = norm(type);
  if (/arriere/.test(t)) return "arriere";
  if (/avant/.test(t)) return "avant";
  return /^pare.?chocs?\s+arriere/.test(norm(titre)) ? "arriere" : "avant";
}

// Même modèle = même marque + même champ « année » du site (ex. « A6 (4B) PHASE 1 06/1997-07/2001 ») + même avant/arrière.
// Sans champ « année », on prend le titre sans l'état (neuf, occasion…) ni les dates.
function groupeDe(p: { title: string; vendor: string; productType: string; annee: { value: string } | null }) {
  const pos = positionDe(p.title, p.productType);
  let base = norm(p.annee?.value ?? "");
  if (!base) {
    base = norm(p.title)
      .replace(/\([^)]*\d{4}[^)]*\)/g, " ")
      .split(/\s[-–—]\s/)[0]
      .replace(/pare.?chocs?\s+(avant|arriere)/g, " ")
      .replace(/\b(pour|occasion|d occasion|neuf|neuve|d origine|origine|constructeur|brut|a peindre|complet|\*+)\b/g, " ")
      .replace(/[*]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    base = base.replace(new RegExp(`^${norm(p.vendor).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s+`), "");
  }
  return `${pos}|${norm(p.vendor)}|${base}`;
}

type Etat = { run: string | null; phase: string; curseur: string | null; ventes: Record<string, number>; jours: number; fini_le: string | null };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const sb = admin();
    const moi = await appelant(req, sb);
    if (!moi || !["admin", "chine"].includes(moi.role)) return json({ erreur: "Accès refusé" }, 403);
    const { forcer } = await req.json().catch(() => ({ forcer: false }));
    const t0 = Date.now();

    const { data: lu } = await sb.from("pare_chocs_stats_etat").select("*").eq("id", 1).maybeSingle();
    let etat: Etat = lu ?? { run: null, phase: "fini", curseur: null, ventes: {}, jours: 365, fini_le: null };
    if (etat.phase === "fini") {
      if (!forcer && etat.fini_le && Date.now() - new Date(etat.fini_le).getTime() < FRAIS_MS) return json({ ok: true, deja: true, maj: etat.fini_le });
      etat = { run: new Date().toISOString(), phase: "produits", curseur: null, ventes: {}, jours: 365, fini_le: etat.fini_le };
    }
    const sauver = async () => {
      const { error } = await sb.from("pare_chocs_stats_etat").upsert({ id: 1, ...etat });
      if (error) throw new Error(error.message);
    };

    const boutique = (Deno.env.get("SHOPIFY_SHOP") ?? "").replace(/\.myshopify\.com$/, "").trim();
    const gql = client(boutique, await jetonShopify(boutique));
    const reste = () => Date.now() - t0 < BUDGET_MS;

    // 1) Tous les pare-chocs actifs du site : stock et modèle de chaque fiche
    while (etat.phase === "produits" && reste()) {
      const d = await gql(Q_PRODUITS, { q: "status:active AND title:pare*", after: etat.curseur });
      const rows = d.products.nodes
        .filter((p: { title: string }) => /pare.?chocs?/i.test(p.title))
        .map((p: { id: string; title: string; vendor: string; productType: string; totalInventory: number; annee: { value: string } | null }) => ({
          produit_id: idCourt(p.id),
          groupe: groupeDe(p),
          stock: p.totalInventory,
          maj: etat.run,
        }));
      if (rows.length) {
        const { error } = await sb.from("pare_chocs_stats").upsert(rows, { onConflict: "produit_id" });
        if (error) throw new Error(error.message);
      }
      if (d.products.pageInfo.hasNextPage) etat.curseur = d.products.pageInfo.endCursor;
      else {
        etat.phase = "commandes";
        etat.curseur = null;
      }
      await sauver();
    }

    // 2) Ventes en ligne des 12 derniers mois par fiche (60 jours si Shopify ne donne pas plus)
    while (etat.phase === "commandes" && reste()) {
      const depuis = new Date(Date.now() - etat.jours * 86400000).toISOString().slice(0, 10);
      let d;
      try {
        d = await gql(Q_COMMANDES, { q: `created_at:>=${depuis}`, after: etat.curseur });
      } catch (e) {
        if (etat.jours === 365 && !etat.curseur) {
          etat.jours = 60;
          continue;
        }
        throw e;
      }
      for (const o of d.orders.nodes) {
        if (o.cancelledAt) continue;
        for (const li of o.lineItems.nodes) {
          if (!li.product) continue;
          const id = idCourt(li.product.id);
          etat.ventes[id] = (etat.ventes[id] ?? 0) + li.quantity;
        }
      }
      if (d.orders.pageInfo.hasNextPage) etat.curseur = d.orders.pageInfo.endCursor;
      else {
        etat.phase = "calcul";
        etat.curseur = null;
      }
      await sauver();
    }

    // 3) Stock total et ventes par modèle, best-sellers, puis on enlève les fiches qui ne sont plus sur le site
    if (etat.phase === "calcul" && reste()) {
      const toutes: { produit_id: string; groupe: string; stock: number | null }[] = [];
      for (let de = 0; ; de += 1000) {
        const { data, error } = await sb.from("pare_chocs_stats").select("produit_id, groupe, stock").eq("maj", etat.run).order("produit_id").range(de, de + 999);
        if (error) throw new Error(error.message);
        toutes.push(...(data ?? []));
        if (!data || data.length < 1000) break;
      }
      const stockGroupe = new Map<string, number>();
      const ventesGroupe = new Map<string, number>();
      for (const p of toutes) {
        stockGroupe.set(p.groupe, (stockGroupe.get(p.groupe) ?? 0) + Math.max(0, p.stock ?? 0));
        const v = etat.ventes[p.produit_id] ?? 0;
        if (v) ventesGroupe.set(p.groupe, (ventesGroupe.get(p.groupe) ?? 0) + v);
      }
      const best = new Set([...ventesGroupe.entries()].sort((a, b) => b[1] - a[1]).slice(0, NB_BEST).map(([g]) => g));
      const rows = toutes.map((p) => ({
        produit_id: p.produit_id,
        groupe: p.groupe,
        stock: p.stock,
        stock_groupe: stockGroupe.get(p.groupe) ?? 0,
        ventes_groupe: ventesGroupe.get(p.groupe) ?? 0,
        best: best.has(p.groupe),
        maj: etat.run,
      }));
      for (let i = 0; i < rows.length; i += 500) {
        const { error } = await sb.from("pare_chocs_stats").upsert(rows.slice(i, i + 500), { onConflict: "produit_id" });
        if (error) throw new Error(error.message);
      }
      await sb.from("pare_chocs_stats").delete().neq("maj", etat.run);
      etat.phase = "fini";
      etat.fini_le = new Date().toISOString();
      etat.ventes = {};
      await sauver();
      return json({ ok: true, fini: true, produits: rows.length, modeles: stockGroupe.size, jours: etat.jours });
    }
    return json({ ok: true, suite: true, phase: etat.phase });
  } catch (e) {
    return json({ erreur: (e as Error).message }, 500);
  }
});
