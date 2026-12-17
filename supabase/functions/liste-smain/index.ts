// Lecture d'une liste de phares avant / feux arrière pris par Smain (photo, PDF ou tableau Excel/CSV) avec Claude.
// Renvoie la date si elle est écrite et une ligne par article. Rien n'est enregistré ici : Moussa vérifie puis enregistre.
import { admin, appelant, cors, json } from "../_shared/commun.ts";

const MODELES = [Deno.env.get("LISTE_SMAIN_MODELE"), "claude-sonnet-5-5", "claude-haiku-5-5"].filter(Boolean) as string[];

const CONSIGNE = `Ceci est une liste de phares de voiture (phares avant et/ou feux arrière) avec des prix, souvent en chinois ou en anglais.
Recopie CHAQUE article de la liste, sans en oublier et sans rien inventer.
Réponds UNIQUEMENT avec un objet JSON (sans texte autour, sans balises) :
{
  "date": "date de la liste si elle est écrite, au format AAAA-MM-JJ, sinon null",
  "titre": "titre court de la liste si on en voit un, sinon null",
  "lignes": [
    {
      "categorie": "avant (phare avant, headlight, 大灯, 前大灯) ou arriere (feu arrière, tail light, 尾灯, 后尾灯) ; si on ne sait pas : avant",
      "marque": "marque du véhicule en français/anglais (ex. BMW, Mercedes, Toyota), sinon null",
      "modele": "modèle du véhicule (ex. X1 F48, Classe C W205, Corolla), sinon null",
      "annees": "années (ex. 2019-2022), sinon null",
      "cote": "gauche, droit, paire ou null (左 = gauche, 右 = droit, 一对 / pair = paire)",
      "reference": "référence de la pièce telle qu'écrite, sinon null",
      "description": "autres précisions utiles traduites en français (LED, xénon, version…), sinon null",
      "qte": 1,
      "prix_rmb": "prix UNITAIRE en yuans (¥, RMB, 元) si écrit, sinon null",
      "prix_eur": "prix UNITAIRE en euros si écrit, sinon null",
      "rang": "SEULEMENT pour un tableau : numéro écrit entre crochets [ligne N] au début de la ligne du tableau où est cet article, sinon null",
      "photo": "SEULEMENT pour une image : cadre de la photo du phare de cet article {\"x\":0,\"y\":0,\"l\":0,\"h\":0} en pixels (x,y = coin haut-gauche), ou null s'il n'y a pas de photo pour cet article"
    }
  ]
}
Règles :
- qte = quantité de l'article (1 si rien n'est écrit).
- Si la liste ne donne qu'un prix total pour une ligne, divise-le par la quantité pour le prix unitaire.
- Un prix sans monnaie sur une liste chinoise est en yuans.
- Les nombres sont des nombres JSON (pas de texte, pas de symbole).
- Photos (liste en image) : beaucoup de listes ont une petite photo du phare à côté de chaque article. Donne le cadre de
  CETTE photo seulement (pas le texte), bien ajusté sur la photo. Deux articles ne partagent pas la même photo, sauf si
  la liste montre une seule photo pour plusieurs lignes.`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const sb = admin();
  const moi = await appelant(req, sb);
  if (!moi) return json({ erreur: "Connecte-toi d'abord." }, 401);
  if (!((moi.role === "admin" && moi.est_patron) || moi.role === "chine")) return json({ erreur: "Accès non autorisé." }, 403);

  let cle = Deno.env.get("ANTHROPIC_API_KEY");
  if (!cle) {
    const { data: conf } = await sb.from("config_interne").select("anthropic_api_key").eq("id", 1).maybeSingle();
    cle = conf?.anthropic_api_key || undefined;
  }
  if (!cle) return json({ erreur: "CLE_MANQUANTE" }, 400);

  const corps = await req.json().catch(() => ({}));
  const f = corps.fichier as { b64?: string; type?: string } | undefined;
  const texte = typeof corps.texte === "string" ? corps.texte.slice(0, 200000) : "";
  // deno-lint-ignore no-explicit-any
  const contenu: any[] = [];
  if (f?.b64 && f.type === "application/pdf") contenu.push({ type: "document", source: { type: "base64", media_type: "application/pdf", data: String(f.b64) } });
  else if (f?.b64) {
    contenu.push({ type: "image", source: { type: "base64", media_type: f.type || "image/jpeg", data: String(f.b64) } });
    const L = Number(corps.largeur) || 0;
    const H = Number(corps.hauteur) || 0;
    if (L && H) contenu.push({ type: "text", text: `L'image fait ${L} × ${H} pixels (0,0 = coin haut-gauche).` });
  }
  else if (texte.trim()) contenu.push({ type: "text", text: `Voici la liste (tableau ou texte copié) :\n\n${texte}` });
  else return json({ erreur: "Aucune liste reçue." }, 400);
  contenu.push({ type: "text", text: CONSIGNE });

  let dernier = "";
  for (const modele of MODELES) {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": cle, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model: modele, max_tokens: 16000, messages: [{ role: "user", content: contenu }] }),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) {
      dernier = d?.error?.message || `Erreur ${r.status}`;
      if (r.status === 401) return json({ erreur: "CLE_INVALIDE" }, 400);
      if (r.status === 404 || /model/i.test(dernier)) continue;
      return json({ erreur: dernier }, 400);
    }
    const sortie = (d.content || []).map((c: { text?: string }) => c.text || "").join("").trim();
    const m = sortie.match(/\{[\s\S]*\}/);
    if (!m) return json({ erreur: "Liste illisible, essaie une photo plus nette." }, 400);
    try {
      const res = JSON.parse(m[0]);
      return json({ ok: true, resultat: res, modele });
    } catch {
      return json({ erreur: "Liste trop longue ou illisible : coupe-la en plusieurs photos." }, 400);
    }
  }
  return json({ erreur: dernier || "Lecture impossible pour le moment." }, 400);
});
