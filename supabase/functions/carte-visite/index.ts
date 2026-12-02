// Lecture d'une carte de visite de fournisseur (photo) avec Claude : les champs sont
// renvoyés traduits en français, le nom et l'adresse d'origine (chinois) sont gardés à part.
// Rien n'est enregistré ici : l'appli remplit le formulaire, la personne vérifie puis enregistre.
import { admin, appelant, cors, json } from "../_shared/commun.ts";

const MODELES = [Deno.env.get("CARTE_MODELE"), "claude-sonnet-5-5", "claude-haiku-5-5"].filter(Boolean) as string[];

const CONSIGNE = (categories: string[]) => `Tu lis une ou plusieurs photos de la carte de visite d'un fournisseur (souvent chinois, parfois en anglais).
Réponds UNIQUEMENT avec un objet JSON (sans texte autour, sans balises), avec ces clés :
{
  "nom": "nom de la société en français ou en lettres latines (nom anglais de la carte s'il existe, sinon traduction française claire)",
  "nom_chinois": "nom de la société exactement en caractères chinois tel qu'écrit sur la carte, sinon null",
  "contact_nom": "nom de la personne (en pinyin ou en lettres latines, avec son titre traduit en français entre parenthèses si présent), sinon null",
  "telephone": "numéro(s) de téléphone/portable avec indicatif (+86 si chinois), séparés par ' / ', sinon null",
  "whatsapp": "numéro WhatsApp s'il est indiqué, sinon null",
  "wechat": "identifiant WeChat s'il est écrit (pas un QR), sinon null",
  "email": "adresse e-mail, sinon null",
  "site_web": "site internet, sinon null",
  "adresse": "adresse complète traduite en français (rue, quartier, ville, province)",
  "adresse_chinois": "adresse exactement en caractères chinois telle qu'écrite, sinon null",
  "ville": "ville seule, en français/pinyin (ex. Danyang, Canton, Ningbo)",
  "produits": "ce que vend la société, traduit en français, en une phrase courte",
  "categories": ["choisis seulement parmi cette liste celles qui correspondent aux produits : ${categories.join(" | ")}"]
}
Ne devine pas : mets null quand une information n'est pas sur la carte. Recopie les numéros sans les modifier.`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const sb = admin();
  const moi = await appelant(req, sb);
  if (!moi) return json({ erreur: "Connecte-toi d'abord." }, 401);
  const { data: p } = await sb.from("profils").select("acces_fournisseurs, est_patron, role").eq("id", moi.id).maybeSingle();
  if (!p?.acces_fournisseurs && !p?.est_patron && p?.role !== "chine") return json({ erreur: "Accès aux fournisseurs non autorisé." }, 403);

  const cle = Deno.env.get("ANTHROPIC_API_KEY");
  if (!cle) return json({ erreur: "CLE_MANQUANTE" }, 400);

  const corps = await req.json().catch(() => ({}));
  const images = (Array.isArray(corps.images) ? corps.images : []).slice(0, 3);
  if (!images.length) return json({ erreur: "Aucune photo reçue." }, 400);
  const categories = (Array.isArray(corps.categories) ? corps.categories : []).map(String).slice(0, 40);

  const contenu = [
    ...images.map((im: { b64: string; type?: string }) => ({
      type: "image",
      source: { type: "base64", media_type: im.type || "image/jpeg", data: String(im.b64) },
    })),
    { type: "text", text: CONSIGNE(categories) },
  ];

  let dernier = "";
  for (const modele of MODELES) {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": cle, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model: modele, max_tokens: 1200, messages: [{ role: "user", content: contenu }] }),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) {
      dernier = d?.error?.message || `Erreur ${r.status}`;
      if (r.status === 401) return json({ erreur: "CLE_INVALIDE" }, 400);
      if (r.status === 404 || /model/i.test(dernier)) continue; // modèle indisponible : on essaie le suivant
      return json({ erreur: dernier }, 400);
    }
    const texte = (d.content || []).map((c: { text?: string }) => c.text || "").join("").trim();
    const m = texte.match(/\{[\s\S]*\}/);
    if (!m) return json({ erreur: "Carte illisible, reprends une photo plus nette." }, 400);
    try {
      const champs = JSON.parse(m[0]);
      if (Array.isArray(champs.categories)) champs.categories = champs.categories.filter((c: string) => categories.includes(c));
      return json({ ok: true, champs, modele });
    } catch {
      return json({ erreur: "Carte illisible, reprends une photo plus nette." }, 400);
    }
  }
  return json({ erreur: dernier || "Lecture impossible pour le moment." }, 400);
});
