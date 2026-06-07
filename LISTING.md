# NVE Flood & Landslide MCP Server

**Give your AI agent a one-call read on Norwegian flood and landslide hazard for any coordinate — straight from NVE's official open map data.**

## Why this server

- **Real-estate risk screening at scale.** Drop in a WGS84 coordinate and get a structured verdict on flood and landslide exposure — ideal for agents triaging property listings before a human ever looks.
- **Insurance pre-checks and underwriting.** Flag flood-zone and quick-clay exposure during intake, with the distinction between "no hit" and "not mapped" made explicit so an agent never reports false safety.
- **Cabin and plot purchase due diligence.** Norwegian cabins often sit in steep terrain; this server surfaces snow/rock, soil/debris and avalanche awareness zones plus official TEK17-relevant 200-year flood zones where detailed mapping exists.
- **Honest uncertainty.** Every response reports mapping/coverage status and a per-datapoint source link, so the agent can reason about *confidence*, not just hits. Awareness zones are explicitly described as "may be exposed — closer assessment advised," never as a final hazard verdict.

## Tools

| Tool | What it returns |
|------|-----------------|
| `hent_flomaktsomhet(lat, lon)` | Whether the point is in NVE's nationwide flood **awareness** zone (coarse GIS analysis), plus whether it falls inside a detailed **200-year flood zone** where such mapping exists. Includes analysis/coverage status so "no hit" is distinguished from "not analysed," plus source, service URL and license per response. |
| `hent_skredaktsomhet(lat, lon)` | Landslide **awareness** hits per type: snow/rock, soil/debris, and quick-clay hazard-grade zones. Decodes NVE/NGU landslide-type codes, reports per-layer mapping status (mapped vs. not mapped), and includes source attribution. |

Both tools take `lat` (57–72) and `lon` (4–32) in WGS84 decimal degrees. Coordinates outside mainland Norway are out of range.

## Install (npm / stdio)

```bash
npx @nor-data/nve-mcp
```

### Claude Desktop

Add to `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "nve": {
      "command": "npx",
      "args": ["-y", "@nor-data/nve-mcp"]
    }
  }
}
```

### Claude Code

```bash
claude mcp add nve -- npx -y @nor-data/nve-mcp
```

### Cursor

Add to `~/.cursor/mcp.json` (or `.cursor/mcp.json` in a project):

```json
{
  "mcpServers": {
    "nve": {
      "command": "npx",
      "args": ["-y", "@nor-data/nve-mcp"]
    }
  }
}
```

## Data source & attribution

Data is served from **NVE — Norges vassdrags- og energidirektorat** (the Norwegian Water Resources and Energy Directorate) via the public `kart.nve.no` ArcGIS REST services, with landslide-type code lists also originating from **NGU** (the Geological Survey of Norway).

- **License:** Norwegian Licence for Open Government Data (**NLOD**) / CC BY. Point lookups require no agreement.
- **Attribution required.** When you display or redistribute results, credit "© NVE" (and "© NGU" for landslide-type data) as the source.
- **No warranty.** Awareness zones ("aktsomhetsområder") are coarse, nationwide screening layers — they indicate where hazard *may* exist and are **not** legally binding hazard zones. This server is a screening aid, not a substitute for a professional geotechnical or hydrological assessment. NVE, NGU, and the server author provide the data and tool "as is," without warranty of any kind.

## Pricing (Apify)

> _Pricing placeholder — to be finalised on the Apify Store listing._
> Pay-per-event: a small flat fee per server start plus a per-tool-call fee (one NVE point lookup). See `.actor/pay_per_event.json` for the current event definitions.
