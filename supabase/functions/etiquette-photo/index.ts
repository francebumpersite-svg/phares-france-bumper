// Lecture de la photo d'une étiquette de phare avec Claude : renvoie les textes, les codes carrés,
// la marque d'homologation (E dans un cercle) et le logo, avec leur place sur l'étiquette.
// Rien n'est enregistré ici : l'appli crée le brouillon, la personne vérifie puis enregistre.
import { admin, appelant, cors, json } from "../_shared/commun.ts";

const MODELES = [Deno.env.get("ETIQUETTE_MODELE"), "claude-sonnet-5-5", "claude-haiku-5-5"].filter(Boolean) as string[];

const CONSIGNE = (L: number, H: number) => `Cette photo montre UNE étiquette collée sur un phare de voiture (déjà recadrée sur l'étiquette).
La photo fait ${L} × ${H} pixels. Repère chaque élément imprimé et sa place EN PIXELS, le plus précisément possible :
x et y = coin haut-gauche, l = largeur, h = hauteur (0,0 = coin haut-gauche de la photo).
Réponds UNIQUEMENT avec un objet JSON (sans texte autour, sans balises) :
{
  "marque": "marque du véhicule si on la reconnaît (logo ou référence), sinon null",
  "modele": "modèle du véhicule si tu peux le déduire (code châssis écrit sur l'étiquette, ex. F48 LCI → X1 F48 LCI ; W205 → Classe C W205 ; ou d'après la référence si tu la connais), sinon null",
  "annees": "années de production probables de ce phare (ex. 2019-2022), sinon null",
  "eclairage": "LED, Xénon, Halogène ou null (marquages : LED → LED ; D1S/D2S/D3S/D5S/D8S → Xénon ; H1/H4/H7/H11/HB3/H15 → Halogène)",
  "reference": "référence principale du phare telle qu'écrite (ex. A117 906 99 00, 7 182 150-01, 5G0 941 006), sinon null",
  "cote": "gauche, droit ou null (links/left/L/LH/G = gauche, rechts/right/R/RH/D = droit ; attention LHD/RHD = sens de conduite, pas le côté)",
  "references": ["toutes les références de pièce écrites sur l'étiquette (constructeur et fabricant), telles qu'écrites"],
  "marche": "europe, conduite_droite, usa ou inconnu",
  "indices_marche": "en quelques mots, les marquages qui montrent le marché (ex. « DOT et SAE, pas de E dans un cercle »), sinon null",
  "elements": [
    { "type": "texte", "texte": "texte exact d'UNE ligne, recopié sans rien corriger", "x": 0, "y": 0, "l": 0, "h": 0, "gras": false, "barre": false },
    { "type": "datamatrix", "x": 0, "y": 0, "l": 0, "h": 0 },
    { "type": "codebarre", "x": 0, "y": 0, "l": 0, "h": 0 },
    { "type": "emark", "num": "chiffre écrit à côté du E dans le cercle", "x": 0, "y": 0, "l": 0, "h": 0 },
    { "type": "logo", "x": 0, "y": 0, "l": 0, "h": 0 }
  ]
}
Règles :
- Un élément "texte" par ligne ou par groupe de mots bien séparé (deux textes ne doivent jamais se chevaucher).
- Pour un texte : x = bord gauche de la première lettre, l = largeur exacte jusqu'au bord droit de la dernière lettre,
  y = haut des majuscules, h = hauteur des majuscules (du haut des majuscules jusqu'à la ligne de base, sans les jambages).
- "barre": true si le texte est barré à la main ou imprimé barré.
- Les flèches s'écrivent avec ← → ↑ ↓.
- "datamatrix" pour chaque code carré (petits carrés noirs et blancs), "codebarre" pour chaque code-barres à lignes
  verticales (seulement les barres, sans le texte en dessous), "logo" pour un logo de marque ou de fabricant.
- N'invente rien : si un texte est illisible, ne le mets pas.
Marché du phare, d'après les marquages :
- "usa" si on voit DOT, SAE, FMVSS ou des codes de faisceau américains sans marque E dans un cercle ;
- "conduite_droite" si les marquages montrent un phare pour circulation à gauche (Royaume-Uni, Irlande, Japon…) :
  flèche horizontale pointant vers la droite près de l'homologation, ou mentions RHD, UK, LHT ;
- "europe" si la marque E dans un cercle est là sans indice de conduite à droite (une double flèche ↔ = réglable, une flèche ← seule ou la mention LHD = conduite à gauche, donc europe) ;
- mention RHD = "conduite_droite" ; mention LHD = "europe" (sauf marquages USA) ;
- un marquage CCC (Chine) sans marque E visible : "inconnu", et l'écrire dans indices_marche ;
- "inconnu" si on ne peut pas savoir.`;

const CONSIGNE_SENS = `Cette photo montre une étiquette collée sur un phare de voiture. Elle est peut-être à l'envers ou couchée.
De combien de degrés faut-il tourner la photo, dans le sens des aiguilles d'une montre, pour que les textes se lisent normalement ?
Réponds UNIQUEMENT avec un objet JSON : {"rotation": 0} ou {"rotation": 90} ou {"rotation": 180} ou {"rotation": 270}`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const sb = admin();
  const moi = await appelant(req, sb);
  if (!moi) return json({ erreur: "Connecte-toi d'abord." }, 401);
  if (!["admin", "vendeur"].includes(moi.role)) return json({ erreur: "Accès non autorisé." }, 403);

  let cle = Deno.env.get("ANTHROPIC_API_KEY");
  if (!cle) {
    const { data: conf } = await sb.from("config_interne").select("anthropic_api_key").eq("id", 1).maybeSingle();
    cle = conf?.anthropic_api_key || undefined;
  }
  if (!cle) return json({ erreur: "CLE_MANQUANTE" }, 400);

  const corps = await req.json().catch(() => ({}));
  const image = corps.image as { b64?: string; type?: string; largeur?: number; hauteur?: number } | undefined;
  if (!image?.b64) return json({ erreur: "Aucune photo reçue." }, 400);
  const L = Number(image.largeur) || 1000;
  const H = Number(image.hauteur) || 1000;

  // Mode « orientation » : on demande seulement de combien tourner la photo pour lire le texte à l'endroit
  const orientation = corps.mode === "orientation";
  const contenu = [
    { type: "image", source: { type: "base64", media_type: image.type || "image/jpeg", data: String(image.b64) } },
    { type: "text", text: orientation ? CONSIGNE_SENS : CONSIGNE(L, H) },
  ];

  let dernier = "";
  for (const modele of MODELES) {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": cle, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model: modele, max_tokens: orientation ? 50 : 3000, messages: [{ role: "user", content: contenu }] }),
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
    if (!m) return json({ erreur: "Étiquette illisible, reprends une photo plus nette." }, 400);
    try {
      const res = JSON.parse(m[0]);
      if (orientation) {
        const r = Number(res.rotation);
        return json({ ok: true, rotation: [0, 90, 180, 270].includes(r) ? r : 0, modele });
      }
      // Pixels → fractions de la photo (ce qu'attend l'appli)
      for (const e of res.elements || []) {
        e.x = Number(e.x) / L;
        e.l = Number(e.l) / L;
        e.y = Number(e.y) / H;
        e.h = Number(e.h) / H;
      }
      return json({ ok: true, resultat: res, modele });
    } catch {
      return json({ erreur: "Étiquette illisible, reprends une photo plus nette." }, 400);
    }
  }
  return json({ erreur: dernier || "Lecture impossible pour le moment." }, 400);
});
