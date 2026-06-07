import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

const NVE_BASE = "https://kart.nve.no/enterprise/rest/services";

// Skredtype-koder fra NVE/NGU sine domener (to ulike kodelister i bruk).
const SKREDTYPE: Record<string, string> = {
  // SkredSnoSteinAkt-domenet (korte koder)
  "1": "Fjellskred",
  "2": "Steinskred",
  "3": "Steinsprang",
  "11": "Leirskred",
  "12": "Kvikkleireskred",
  "13": "Andre løsmasseskred",
  "14": "Flomskred",
  "20": "Snøskred, uspesifisert",
  "21": "Tørt snøskred",
  "22": "Vått snøskred",
  "23": "Sørpeskred",
  "24": "Snø og steinskred",
  "31": "Isnedfall",
  "41": "Undervannsskred",
  "99": "Uspesifisert",
  // JordFlomskredAktsomhet-domenet (NVE full kodeliste)
  "110": "Steinskred, uspesifisert",
  "111": "Steinsprang (< 100 m3)",
  "112": "Lite fjellskred (100–10000 m3)",
  "113": "Fjellskred (> 10000 m3)",
  "130": "Snøskred, uspesifisert",
  "131": "Vått snøskred",
  "132": "Tørt snøskred",
  "133": "Sørpeskred",
  "140": "Løsmasseskred, uspesifisert",
  "141": "Kvikkleireskred",
  "142": "Flomskred",
  "143": "Leirskred",
  "144": "Jordskred",
  "145": "Jordskred, uspesifisert",
  "200": "Samlet skredfare for alle skredtyper i bratt terreng",
};

type ArcgisFeature = { attributes?: Record<string, unknown> };

async function arcgisPointQuery(
  service: string,
  layer: number,
  lat: number,
  lon: number,
): Promise<ArcgisFeature[]> {
  const geom = JSON.stringify({ x: lon, y: lat, spatialReference: { wkid: 4326 } });
  const url = new URL(`${NVE_BASE}/${service}/MapServer/${layer}/query`);
  url.searchParams.set("geometry", geom);
  url.searchParams.set("geometryType", "esriGeometryPoint");
  url.searchParams.set("inSR", "4326");
  url.searchParams.set("spatialRel", "esriSpatialRelIntersects");
  url.searchParams.set("outFields", "*");
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("f", "json");
  const res = await fetch(url, { headers: { Accept: "application/json" } });
  if (!res.ok) {
    throw new Error(`NVE ${res.status} ${res.statusText} for ${service}/${layer}`);
  }
  const data = (await res.json()) as { error?: { code?: number; message?: string }; features?: ArcgisFeature[] };
  if (data.error) {
    throw new Error(`NVE API-feil for ${service}/${layer}: ${data.error.code} ${data.error.message ?? ""}`);
  }
  return data.features ?? [];
}

function isoDato(epochMs: unknown): string | undefined {
  if (typeof epochMs !== "number" || !Number.isFinite(epochMs)) return undefined;
  try {
    return new Date(epochMs).toISOString().slice(0, 10);
  } catch {
    return undefined;
  }
}

function dekodSkredtype(raw: unknown): { kode: unknown; betydning?: string } {
  return { kode: raw, betydning: SKREDTYPE[String(raw)] };
}

export const FLOMAKTSOMHET_DESC =
  "Sjekk om et koordinat (WGS84) ligger i NVE sitt flom-aktsomhetsområde (landsdekkende GIS-analyse) og i detaljert kartlagt flomsone (200-årsflom) der slik finnes. Returnerer også om punktet er innenfor analysert/kartlagt område, slik at 'ingen treff' kan skilles fra 'ikke kartlagt'. Kilde: NVE (kart.nve.no), åpne data.";

export const SKREDAKTSOMHET_DESC =
  "Sjekk om et koordinat (WGS84) ligger i NVE sine skred-aktsomhetsområder: snø-/steinskred, jord-/flomskred og kvikkleire (faregradssoner). Returnerer treff per skredtype med dekodet skredtype og kartleggingsstatus, slik at 'ingen treff' kan skilles fra 'ikke kartlagt'. Kilde: NVE/NGU (kart.nve.no), åpne data.";

export const COORD_SCHEMA = {
  lat: z.number().min(57).max(72).describe("Breddegrad (WGS84, f.eks. 59.93 for Oslo)"),
  lon: z.number().min(4).max(32).describe("Lengdegrad (WGS84, f.eks. 10.76 for Oslo)"),
};

export async function hentFlomaktsomhet(lat: number, lon: number) {
  const [aktsomhet, dekning, flomsone200, flomsoneAnalyse] = await Promise.all([
    arcgisPointQuery("Flomaktsomhet", 1, lat, lon), // Flom_aktsomhetsomrade
    arcgisPointQuery("Flomaktsomhet", 2, lat, lon).catch(() => null), // FlomAktsomhet_Dekning
    arcgisPointQuery("Flomsoner2", 17, lat, lon).catch(() => null), // Flomsone_200arsflom
    arcgisPointQuery("Flomsoner2", 0, lat, lon).catch(() => null), // FlomsoneAnalyseomraade
  ]);

  const iAktsomhet = aktsomhet.length > 0;
  const detaljer = aktsomhet.map((f) => ({
    objekttype: f.attributes?.objekttype,
    vassdragsomrade: f.attributes?.vassomr,
    maksimalVannstandstigningM: f.attributes?.maksvannstand ?? f.attributes?.vannstand,
    dtmKilde: f.attributes?.dtmkilde,
    oppdatert: isoDato(f.attributes?.oppdateringsdato),
    opphav: f.attributes?.opphav,
  }));

  const harDetaljertFlomsonekart = flomsoneAnalyse === null ? null : flomsoneAnalyse.length > 0;
  const i200arsFlomsone = flomsone200 === null ? null : flomsone200.length > 0;

  return {
    lat,
    lon,
    flomAktsomhet: {
      treff: iAktsomhet,
      forklaring: iAktsomhet
        ? "Punktet ligger i NVE sitt flom-aktsomhetsområde. Dette er en grov, landsdekkende GIS-analyse som markerer arealer som KAN være flomutsatt — ikke en flomfaresone. Brukes som varsel om at nærmere vurdering anbefales."
        : "Punktet ligger ikke i flom-aktsomhetsområde.",
      detaljer,
      dekning:
        dekning === null
          ? "ukjent (dekningslag utilgjengelig)"
          : dekning.length > 0
            ? "innenfor analysert område"
            : "utenfor analysert område — 'ingen treff' betyr her 'ikke analysert', ikke 'trygt'",
    },
    detaljertFlomsone: {
      harKartlegging: harDetaljertFlomsonekart,
      i200arsFlomsone,
      forklaring:
        harDetaljertFlomsonekart === null
          ? "Flomsone-laget utilgjengelig."
          : harDetaljertFlomsonekart
            ? i200arsFlomsone
              ? "Punktet ligger i detaljert kartlagt 200-årsflomsone (TEK17 §7-2 sikkerhetsklasse F2-referanse)."
              : "Området har detaljert flomsonekart, og punktet ligger UTENFOR 200-årsflomsonen."
            : "Området har ikke detaljert flomsonekart — kun aktsomhetsnivået er tilgjengelig.",
    },
    kilde: {
      navn: "NVE — Norges vassdrags- og energidirektorat",
      tjeneste: `${NVE_BASE}/Flomaktsomhet/MapServer`,
      innsyn: "https://temakart.nve.no/tema/flomaktsomhet",
      lisens: "Åpne data (NLOD/CC BY), punktoppslag uten avtale",
    },
  };
}

export async function hentSkredaktsomhet(lat: number, lon: number) {
  const [snoStein, snoSteinKartlagt, jordFlom, kvikkleireFaregrad, kvikkleireKartlagt] = await Promise.all([
    arcgisPointQuery("SkredSnoSteinAkt", 0, lat, lon), // Aktsomhetsomrade
    arcgisPointQuery("SkredSnoSteinAkt", 1, lat, lon).catch(() => null), // KartlagtOmrade
    arcgisPointQuery("JordFlomskredAktsomhet", 1, lat, lon), // feature-laget (lag 0 er raster)
    arcgisPointQuery("SkredKvikkleire2", 0, lat, lon), // KvikkleireFaregrad
    arcgisPointQuery("SkredKvikkleire2", 2, lat, lon).catch(() => null), // KvikkleireKartlagtOmrade
  ]);

  const mapFeature = (f: ArcgisFeature) => ({
    objekttype: f.attributes?.objekttype,
    skredtype: dekodSkredtype(f.attributes?.skredtype),
    skredfarevurdering: f.attributes?.skredfarevurdering,
    faregrad: f.attributes?.faregrad ?? f.attributes?.fgrad ?? undefined,
    risikoklasse: f.attributes?.risiko ?? f.attributes?.risikoklasse ?? undefined,
    omradeNavn: f.attributes?.skredomrnavn ?? f.attributes?.omradenavn ?? undefined,
    opphav: f.attributes?.opphav,
    noyaktighetM: f.attributes?.noyaktighet,
    oppdatert: isoDato(f.attributes?.oppdateringsdato),
  });

  return {
    lat,
    lon,
    snoSteinskred: {
      treff: snoStein.length > 0,
      detaljer: snoStein.map(mapFeature),
      kartlagt:
        snoSteinKartlagt === null
          ? "ukjent (kartlagt-lag utilgjengelig)"
          : snoSteinKartlagt.length > 0
            ? "innenfor kartlagt område"
            : "utenfor kartlagt område — 'ingen treff' betyr her 'ikke kartlagt', ikke 'trygt'",
    },
    jordFlomskred: {
      treff: jordFlom.length > 0,
      detaljer: jordFlom.map(mapFeature),
      merknad:
        "Landsdekkende aktsomhetskart (NGU/NVE). Ingen egen dekningsflate — kartet er i praksis landsdekkende for bratt terreng.",
    },
    kvikkleire: {
      treff: kvikkleireFaregrad.length > 0,
      detaljer: kvikkleireFaregrad.map(mapFeature),
      kartlagt:
        kvikkleireKartlagt === null
          ? "ukjent (kartlagt-lag utilgjengelig)"
          : kvikkleireKartlagt.length > 0
            ? "innenfor kartlagt område"
            : "utenfor kartlagt område — kvikkleirekartlegging dekker kun utvalgte områder (under marin grense); 'ingen treff' betyr ofte 'ikke kartlagt'",
    },
    forklaring:
      "Aktsomhetsområder er grove, landsdekkende analyser som markerer arealer som KAN være utsatt — de er ikke faresoner og innebærer ikke at skred vil skje. Treff betyr at nærmere vurdering anbefales (jf. NVEs veiledere og TEK17 §7-3).",
    kilde: {
      navn: "NVE/NGU",
      tjenester: [
        `${NVE_BASE}/SkredSnoSteinAkt/MapServer`,
        `${NVE_BASE}/JordFlomskredAktsomhet/MapServer`,
        `${NVE_BASE}/SkredKvikkleire2/MapServer`,
      ],
      innsyn: "https://temakart.nve.no/tema/skredaktsomhet",
      lisens: "Åpne data (NLOD/CC BY), punktoppslag uten avtale",
    },
  };
}

/**
 * Register the NVE tools on an McpServer instance.
 * `onToolCall` is invoked with the tool name before each call returns — used by the
 * Apify entry point to emit pay-per-event charges. The stdio entry point omits it.
 */
export function registerNveTools(
  server: McpServer,
  onToolCall?: (toolName: string) => Promise<void> | void,
): void {
  server.tool("hent_flomaktsomhet", FLOMAKTSOMHET_DESC, COORD_SCHEMA, async ({ lat, lon }) => {
    if (onToolCall) await onToolCall("hent_flomaktsomhet");
    const resultat = await hentFlomaktsomhet(lat, lon);
    return { content: [{ type: "text", text: JSON.stringify(resultat, null, 2) }] };
  });

  server.tool("hent_skredaktsomhet", SKREDAKTSOMHET_DESC, COORD_SCHEMA, async ({ lat, lon }) => {
    if (onToolCall) await onToolCall("hent_skredaktsomhet");
    const resultat = await hentSkredaktsomhet(lat, lon);
    return { content: [{ type: "text", text: JSON.stringify(resultat, null, 2) }] };
  });
}
