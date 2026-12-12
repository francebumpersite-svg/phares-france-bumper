// Recherche des pare-chocs du site (Shopify), en LECTURE SEULE, pour l'onglet « Commande pare-chocs ».
// Ne fait que des requêtes GraphQL "query" : rien n'est jamais modifié dans Shopify.
import { admin, appelant, cors, json } from "../_shared/commun.ts";

const VERSION_API = "2025-10";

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

const Q = `query($q: String) {
  products(first: 60, query: $q, sortKey: TITLE) {
    nodes { id title vendor productType totalInventory variants(first: 1) { nodes { sku } }
      annee: metafield(namespace: "custom", key: "ann_e") { value }
      refOe: metafield(namespace: "custom", key: "reference_constructeur_mpn_") { value } }
  }
}`;

// Avant ou arrière : d'abord le type de produit, sinon le début du titre (« Pare-choc arrière … »)
function positionDe(titre: string, type: string) {
  const t = `${type || ""}`.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (/arriere/.test(t)) return "arriere";
  if (/avant/.test(t)) return "avant";
  const d = titre.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  return /^pare.?chocs?\s+arriere/.test(d) ? "arriere" : "avant";
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const sb = admin();
    const moi = await appelant(req, sb);
    if (!moi || !["admin", "chine"].includes(moi.role)) return json({ erreur: "Accès refusé" }, 403);
    const { q, position } = await req.json().catch(() => ({ q: "", position: "" }));
    // Mots tapés (« clio 5 avant ») : chacun doit se trouver dans le titre
    const mots = String(q || "")
      .normalize("NFD").replace(/[̀-ͯ]/g, "")
      .replace(/[^a-zA-Z0-9 ]/g, " ").split(/\s+/).filter((m) => m.length > 0).slice(0, 6);
    if (!mots.length) return json({ produits: [] });
    // Avant / arrière choisi dans l'appli : on ne garde que ceux-là
    const pos = position === "avant" ? " AND title:*avant*" : position === "arriere" ? " AND (title:*arriere* OR title:*arrière*)" : "";
    const filtre = `status:active AND title:pare* AND ${mots.map((m) => `title:*${m}*`).join(" AND ")}${pos}`;
    const boutique = (Deno.env.get("SHOPIFY_SHOP") ?? "").replace(/\.myshopify\.com$/, "").trim();
    const jeton = await jetonShopify(boutique);
    const r = await fetch(`https://${boutique}.myshopify.com/admin/api/${VERSION_API}/graphql.json`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": jeton },
      body: JSON.stringify({ query: Q, variables: { q: filtre } }),
    });
    const d = await r.json();
    if (d.errors) throw new Error(JSON.stringify(d.errors));
    const produits = d.data.products.nodes
      .filter((p: { title: string }) => /pare.?chocs?/i.test(p.title))
      .filter((p: { title: string; productType: string }) => !position || positionDe(p.title, p.productType) === position)
      .map((p: { id: string; title: string; vendor: string; productType: string; totalInventory: number; variants: { nodes: { sku: string | null }[] }; annee: { value: string } | null; refOe: { value: string } | null }) => ({
        id: p.id.split("/").pop(),
        titre: p.title,
        marque: p.vendor,
        type: p.productType,
        position: positionDe(p.title, p.productType),
        stock: p.totalInventory,
        sku: p.variants.nodes[0]?.sku ?? null,
        annee: p.annee?.value ?? null, // ex. « A6 (4B) PHASE 1 06/1997-07/2001 » ou « … DEPUIS 09/2017 »
        ref_oe: p.refOe?.value ?? null,
      }));
    return json({ produits });
  } catch (e) {
    return json({ erreur: (e as Error).message }, 500);
  }
});
