"use client";

import { Fragment, useRef, useState } from "react";
import styles from "./CampusMap.module.css";
import { DateChips } from "@/features/availability/DateChips";
import { TimeBar } from "@/features/availability/TimeBar";
import { DurationToggle, type DurationPref } from "@/features/availability/DurationToggle";
import type { OpenHours } from "@/lib/time/hours";
import type { Library } from "@/domain/types";
import { BookMark } from "@/components/ui";

/** One library's headline for the map: how many of its rooms are free at the time. */
export interface LibStat {
  library: Library;
  free: number;
  total: number;
  closed: boolean; // library is closed at the selected time (incl. absent-grid days)
  pending?: boolean; // snapshot hasn't loaded yet → show a muted "updating" beacon
  opensLabel: string | null; // e.g. "9:00am" if it opens later that day, else null
  nextFree: number | null; // soonest minute a room frees up when 0 open now (else null)
  nextFreeLabel: string | null; // formatted nextFree, e.g. "6:00pm"
}

/** Shared date/time controls for the map (drive every library's ring at once). */
export interface MapTimeControls {
  dateKeys: string[];
  dateIdx: number;
  onSelectDate: (i: number) => void;
  selMin: number;
  onScrub: (min: number) => void;
  nowMin: number;
  live: boolean;
  onNow: () => void;
  freeAt: (min: number) => number; // total free across all libraries at a minute
  total: number; // total rooms across all libraries
  totalAt: (min: number) => number; // rooms in libraries OPEN at a minute (closed drop out)
  nextFree: number | null; // earliest minute ANY library has a bookable room (0 open now)
  onJump: (min: number) => void; // scrub to a minute (used by the "Next open" jump)
  open: OpenHours; // union of both libraries' open intervals → greys only all-closed time
  axisStart: number; // visible axis bounds (extended to a full day when any lib is 24h)
  axisEnd: number;
}

// Status is RELATIVE to the building's room count so it reads the same whether a
// library has 6 rooms (Butler) or 17 (Uris).
function statusOf(free: number, total: number): { cls: string; color: string; word: string } {
  const r = total ? free / total : 0;
  const cls = free === 0 || r <= 0.15 ? "full" : r <= 0.4 ? "limited" : "free";
  const word =
    free === 0 ? "Fully booked" : r <= 0.15 ? "Nearly full" : r <= 0.4 ? "Filling up" : "Plenty open";
  return { cls, color: `var(--${cls})`, word };
}

// Hand-placed positions for each clickable library on the bespoke Morningside map.
// Butler is the hero at the bottom; Uris sits on the north spine (its real-ish
// location) with a dome motif echoing its round reading room; NoCo (Science & Eng /
// Northwest Corner Building) is the hero in the top-left corner — its real spot on
// campus — with a glass-tower motif echoing the modern NWC building.
const PLACEMENT: Record<
  string,
  {
    hero: React.CSSProperties;
    ring: React.CSSProperties;
    motif?: "pillars" | "dome" | "tower" | "book"; // optional: a hero can carry no motif icon
    tall?: boolean;
    sub?: string; // optional small subtitle under the hero name (e.g. the building)
    shape?: "house"; // render as a rounded SVG "house" silhouette instead of a card
  }
> = {
  butler: {
    hero: { left: "28%", top: "85%", width: "44%", height: "14%" },
    ring: { left: "50%", top: "82.5%" },
  },
  uris: {
    hero: { left: "34%", top: "24%", width: "32%", height: "13%" },
    ring: { left: "50%", top: "21.5%" },
  },
  // NoCo (Northwest Corner Building): a thin VERTICAL slab in the top-left corner, kept
  // SHORT (not a full-height tower). Its short name is stacked upright down the slab and
  // the count ring caps the top as a live beacon.
  "science-eng": {
    hero: { left: "2.5%", top: "3%", width: "12%", height: "22%" },
    ring: { left: "20.5%", top: "14%" }, // just right of the slab, vertically centered
    motif: "tower",
    tall: true,
  },
  // Lehman — on the EAST CAMPUS map, the International Affairs Building (SIPA), where the
  // Social Sciences Library sits. Pulled toward the center of the top strip (beside the
  // narrowed East Campus slab) rather than jammed in the NW corner; ring as a top-right
  // beacon beside the "Live" badge, with the building name as a subtitle under "Lehman".
  lehman: {
    hero: { left: "18%", top: "7%", width: "38%", height: "16%" },
    ring: { left: "37%", top: "27%" }, // bottom-center pin hanging below the card
    motif: "book",
  },
  // Social Work (CSSW) — a gabled "house" silhouette hero capping the TOP of the East Campus
  // residence block (its real spot is north of this frame; here it sits on top of the
  // residence). The count ring beacons the gable peak; book-spines motif; the name wraps in
  // the wide house body below the gable.
  "social-work": {
    hero: { left: "61%", top: "1.5%", width: "21%", height: "21.5%" }, // top-right; bottom (23%) aligns with Lehman's
    ring: { left: "71.5%", top: "26%" }, // pin hanging at the house base, resting on East Campus
    motif: "book",
    shape: "house",
  },
  // Milstein — on the BARNARD map, the Milstein Center for Teaching & Learning: a TALL
  // block in the left-center column (its real spot, below Altschul and above Barnard
  // Hall), with Futter Field alongside it on the Broadway side. Ring caps the top-center
  // as the live beacon so the name shows below; book-spines motif (Barnard Library lives
  // on Milstein's 2nd–4th floors).
  milstein: {
    hero: { left: "11%", top: "38%", width: "28%", height: "19%" },
    ring: { left: "25%", top: "35.5%" }, // top-center beacon so the name shows below
    motif: "book",
  },
};

// The swipeable campuses, left → right. Morningside (the live map) sits in the middle
// so the app launches on it. All three now carry at least one live library — Milstein on
// Barnard, Lehman on East Campus — amid real-ish silhouette scenery.
const CAMPUSES = ["barnard", "morningside", "east-campus"] as const;
const CAMPUS_LABEL: Record<(typeof CAMPUSES)[number], string> = {
  barnard: "Barnard",
  morningside: "Morningside",
  "east-campus": "East Campus",
};
const START_IDX = 1; // launch centered on Morningside

export function CampusMap({
  libs,
  onEnter,
  whenLabel,
  time,
  duration,
}: {
  libs: LibStat[];
  onEnter: (library: Library) => void;
  whenLabel: string;
  time: MapTimeControls;
  duration: { value: DurationPref; onChange: (p: DurationPref) => void };
}) {
  const B = styles; // shorthand

  // Which campus is on screen. Swipe (touch), the edge arrows, or the dots move it;
  // clamped to the ends — no wrap — so the arrows can hide at Barnard / East Campus.
  const [idx, setIdx] = useState(START_IDX);
  const go = (next: number) => setIdx(Math.max(0, Math.min(CAMPUSES.length - 1, next)));
  const startX = useRef<number | null>(null);
  const onTouchStart = (e: React.TouchEvent) => {
    startX.current = e.touches[0].clientX;
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    if (startX.current == null) return;
    const dx = e.changedTouches[0].clientX - startX.current;
    const TH = 45; // px before a drag counts as a swipe
    if (dx <= -TH) go(idx + 1);
    else if (dx >= TH) go(idx - 1);
    startX.current = null;
  };
  const shift = { transform: `translateX(${-idx * 100}%)` }; // both tracks move together

  // Each library declares which campus it lives on; a map only draws its own campus's
  // live heroes (so Morningside's rings stay on Morningside, Lehman's on East Campus).
  const libsByCampus = (c: (typeof CAMPUSES)[number]) =>
    libs.filter((l) => l.library.campus === c);

  // Live library heroes for one campus: a tappable count ring + a hero tile with its
  // motif, overlaid on that campus's scenery. Reused by every map that has live
  // libraries (Morningside; East Campus once Lehman lands) — a campus with no PLACEMENT
  // entry for a lib simply draws nothing.
  const renderHeroes = (campusLibs: LibStat[]) =>
    campusLibs.map(({ library, free, total, closed, pending }) => {
      const place = PLACEMENT[library.slug];
      if (!place) return null;
      const color = pending || closed ? "var(--ink-faint)" : statusOf(free, total).color;
      return (
        <Fragment key={library.slug}>
          {/* The count ring is a tap target too (not just the hero card). */}
          <button
            className={`${B.ring} ${pending ? B.ringPending : closed ? B.ringClosed : ""}`}
            style={{
              "--ring-color": color,
              left: place.ring.left,
              top: place.ring.top,
              boxShadow: `0 8px 18px -6px rgba(var(--shadow),.5), 0 0 0 3px ${color}`,
            } as React.CSSProperties}
            onClick={() => onEnter(library)}
            aria-label={
              pending
                ? `${library.name} — updating`
                : `Open ${library.name} — ${closed ? "closed" : `${free} of ${total} open`}`
            }
          >
            <span className={B.cnt} style={{ color }}>{pending ? "…" : closed ? "✕" : free}</span>
          </button>
          <button
            className={`${B.hero} ${B[library.slug]}`}
            style={place.hero}
            onClick={() => onEnter(library)}
            aria-label={`Open ${library.name}`}
          >
            {place.tall ? (
              // A thin vertical slab (NoCo): the short name stacked UPRIGHT, each letter
              // facing the viewer. Carries the same "Live" badge as the other heroes (at the
              // foot of the slab) so every live library is labelled, not just the wide cards.
              <>
                {!pending && <span className={B.live}><i />Live</span>}
                <span className={B.nmV}>
                  {library.shortName.split("").map((ch, i) => (
                    <span key={i}>{ch}</span>
                  ))}
                </span>
              </>
            ) : place.shape === "house" ? (
              // A rounded "house" silhouette (Social Work), drawn as an SVG so the corners
              // round cleanly and the accent stroke stays even — the clipped-div version
              // couldn't carry a real border. Just the name sits in the body; the pin rings it.
              <>
                <svg className={B.houseSvg} viewBox="0 0 100 132" aria-hidden="true">
                  <defs>
                    <linearGradient id="swHouseFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0" stopColor="#fbf7ec" />
                      <stop offset="1" stopColor="#f0e7d1" />
                    </linearGradient>
                  </defs>
                  <path
                    d="M58.9 12.1 L87.1 37.9 Q96 46 96 58 L96 116 Q96 128 84 128 L16 128 Q4 128 4 116 L4 58 Q4 46 12.9 37.9 L41.1 12.1 Q50 4 58.9 12.1 Z"
                    fill="url(#swHouseFill)"
                    stroke="var(--accent)"
                    strokeWidth="3.5"
                    strokeLinejoin="round"
                  />
                </svg>
                {!pending && <span className={B.live}><i />Live</span>}
                {/* stacked — one word per line, centered in the house body */}
                <div className={B.nm}>
                  {library.shortName.split(" ").map((w, i) => (
                    <span key={i} className={B.nmLine}>{w}</span>
                  ))}
                </div>
              </>
            ) : (
              <>
                {/* Marks this as one of the few LIVE, tappable buildings among the
                    decorative campus — the rest are static scenery. Hidden while the
                    snapshot is still loading (no live data to stand behind yet). */}
                {!pending && <span className={B.live}><i />Live</span>}
                {place.motif === "pillars" ? (
                  <div className={B.pillars}><i /><i /><i /><i /><i /><i /></div>
                ) : place.motif === "dome" ? (
                  <div className={B.dome} />
                ) : place.motif === "book" ? (
                  <div className={B.book}><i /><i /><i /></div>
                ) : place.motif === "tower" ? (
                  <div className={B.tower}><i /><i /><i /></div>
                ) : null}
                {/* A long name won't fit the small tile, so a library shows its short
                    name when the full one is long. */}
                <div className={B.nm}>{library.name.length > 16 ? library.shortName : library.name}</div>
                {/* Optional building subtitle (e.g. Lehman → "International Affairs"). */}
                {place.sub && <div className={B.sub}>{place.sub}</div>}
              </>
            )}
          </button>
        </Fragment>
      );
    });

  // ── The three map scenes (Barnard · Morningside · East Campus) ──────────────
  // Barnard: a legible plan of the real campus — labeled footprints (same muted fill +
  // hairline as the CU/Morningside map) on one connected green campus lawn, so the gaps
  // between them read as planted paths. Framed by Claremont Ave (west) and Broadway (east),
  // 120th St → 116th St. Milbank wraps the north; Altschul sits below-left and the
  // angular Diana Center upper-east; Milstein (the live hero) holds the left-center column
  // with Futter Field — just open green, labeled — alongside it on the Broadway side;
  // Barnard Hall is below Milstein; the south residence squares (Vagelos / Sulz. Annex /
  // Hewitt / Brooks / Reid) are blank blue footprints with Sulzberger labeled on Broadway.
  // Scoped via `.barnard` so the muted Morningside / East-Campus maps are untouched.
  const barnardMap = (
    <div className={`${B.mapWrap} ${B.barnard}`}>
      {/* Claremont Ave (west) + Broadway (east) — vertical labels on the cream margins. */}
      <div className={`${B.ave} ${B.aveL}`}><span>Claremont Ave</span></div>
      <div className={`${B.ave} ${B.aveR}`}><span>Broadway</span></div>

      {/* One connected campus lawn the buildings sit on (gaps read as planted paths). */}
      <div className={B.blawn} />

      {/* NORTH (120th St): Milbank — a plain rounded block spanning the top of campus. */}
      <div className={B.cb} style={{ left: "10%", top: "2%", width: "79%", height: "13%" }}>Milbank Hall</div>

      {/* MIDDLE: Altschul (left column) + the angular Diana Center (Broadway side). */}
      <div className={B.cb} style={{ left: "11%", top: "23%", width: "28%", height: "13%" }}>Altschul Hall</div>
      <div className={`${B.cb} ${B.diana}`} style={{ left: "51%", top: "22%", width: "34%", height: "15%" }}>Diana Center</div>

      {/* Futter Field — just the open green, labeled (Milstein hero sits to its left). */}
      <div className={B.bfield} style={{ left: "51%", top: "40%", width: "34%", height: "28%" }}>Futter Field</div>

      {/* CENTER-LEFT: Barnard Hall directly below Milstein (the live hero, drawn last). */}
      <div className={B.cb} style={{ left: "11%", top: "59%", width: "28%", height: "12%" }}>Barnard Hall</div>

      {/* SOUTH (116th St): the Quad residence halls wrap into a U around a green courtyard —
          two arms (Hewitt / Sulzberger) rising from a Brooks + Reid base, all touching, the
          open top letting the lawn show through. Same muted `.cb` fill as the rest of campus. */}
      <div className={B.cb} style={{ left: "11%", top: "72%", width: "15%", height: "14%" }}>Hewitt</div>
      <div className={B.cb} style={{ left: "70%", top: "72%", width: "15%", height: "14%" }}>Sulzberger</div>
      <div className={B.cb} style={{ left: "11%", top: "86%", width: "37%", height: "10%" }}>Brooks</div>
      <div className={B.cb} style={{ left: "48%", top: "86%", width: "37%", height: "10%" }}>Reid</div>

      {/* Live library hero: Milstein (Barnard Library), over its left-center footprint. */}
      {renderHeroes(libsByCampus("barnard"))}
    </div>
  );

  // Morningside: the live campus — mirrored scenery plus the tappable library heroes.
  const morningsideMap = (
    <div className={B.mapWrap}>
      <div className={`${B.zone} ${B.north}`} />
      <div className={`${B.zone} ${B.south}`} />
      <div className={B.walk}><span>College Walk</span></div>

      {/* NORTH — edge verticals (mirrored L/R). The NW Corner block that used to sit
          at top-left is now the live NoCo hero (Northwest Corner Building). */}
      <div className={`${B.cb} ${B.v} ${B.lt}`} style={{ left: "1.5%", top: "26%", width: "6%", height: "6%" }}>Chandler</div>
      <div className={`${B.cb} ${B.v} ${B.lt}`} style={{ left: "1.5%", top: "33%", width: "6%", height: "11%" }}>Math</div>
      <div className={`${B.cb} ${B.v} ${B.lt}`} style={{ left: "1.5%", top: "45%", width: "6%", height: "10%" }}>Lewisohn</div>
      <div className={`${B.cb} ${B.v} ${B.lt}`} style={{ left: "92.5%", top: "2%", width: "6%", height: "13%" }}>Comp Sci</div>
      <div className={`${B.cb} ${B.v} ${B.lt}`} style={{ left: "92.5%", top: "16.5%", width: "6%", height: "12%" }}>Fairchild</div>
      <div className={`${B.cb} ${B.v} ${B.lt}`} style={{ left: "92.5%", top: "31%", width: "6%", height: "12%" }}>Fayer</div>
      <div className={`${B.cb} ${B.v} ${B.lt}`} style={{ left: "92.5%", top: "45%", width: "6%", height: "10%" }}>Philo</div>

      {/* NORTH — top row (Pupin | Schapiro | Mudd) */}
      <div className={B.cb} style={{ left: "11%", top: "1.5%", width: "18%", height: "6.5%" }}>Pupin</div>
      <div className={B.cb} style={{ left: "39%", top: "1.5%", width: "22%", height: "9%" }}>Schapiro</div>
      <div className={B.cb} style={{ left: "71%", top: "1.5%", width: "18%", height: "6.5%" }}>Mudd</div>


      {/* NORTH — Havemeyer | · | Schermerhorn (mirrored) */}
      <div className={B.cb} style={{ left: "11%", top: "19%", width: "16%", height: "11%" }}>Havemeyer</div>
      <div className={B.cb} style={{ left: "73%", top: "19%", width: "16%", height: "11%" }}>Schermerhorn</div>

      {/* NORTH — Low Library + Earl | Avery (mirrored, between Math/Lewisohn level) */}
      <div className={B.cb} style={{ left: "11%", top: "39.5%", width: "12%", height: "6%" }}>Earl</div>
      <div className={B.cb} style={{ left: "35%", top: "40%", width: "30%", height: "14%", fontSize: "11px", fontWeight: 800 }}>Low Library</div>
      <div className={B.cb} style={{ left: "73%", top: "34%", width: "10%", height: "10%" }}>Avery<span className={B.so}>soon</span></div>

      {/* NORTH — Dodge | Kent (mirrored) */}
      <div className={B.cb} style={{ left: "11%", top: "50%", width: "18%", height: "5%" }}>Dodge</div>
      <div className={B.cb} style={{ left: "71%", top: "50%", width: "18%", height: "5%" }}>Kent</div>

      {/* SOUTH — Pulitzer | Hamilton (mirrored) */}
      <div className={B.cb} style={{ left: "11%", top: "64%", width: "18%", height: "6.5%" }}>Pulitzer</div>
      <div className={B.cb} style={{ left: "71%", top: "64%", width: "18%", height: "6.5%" }}>Hamilton</div>

      {/* SOUTH — Furnald | Hartley (mirrored edge verticals) */}
      <div className={`${B.cb} ${B.v} ${B.lt}`} style={{ left: "1.5%", top: "72%", width: "6%", height: "13%" }}>Furnald</div>
      <div className={`${B.cb} ${B.v} ${B.lt}`} style={{ left: "92.5%", top: "72%", width: "6%", height: "13%" }}>Hartley</div>

      {/* SOUTH — lawns + sundial */}
      <div className={B.lawn} style={{ left: "29%", top: "73%", width: "18%" }}>South Field<br />West</div>
      <div className={B.lawn} style={{ left: "53%", top: "73%", width: "18%" }}>South Field<br />East</div>
      <div className={B.sundial}><span>Sundial</span></div>

      {/* SOUTH — bottom row: Lerner/Carman | Butler | John Jay (mirrored, hug borders) */}
      <div className={B.cb} style={{ left: "1.5%", top: "86%", width: "20%", height: "6%" }}>Lerner Hall</div>
      <div className={B.cb} style={{ left: "1.5%", top: "92.5%", width: "20%", height: "6%" }}>Carman</div>
      <div className={B.cb} style={{ left: "78.5%", top: "86%", width: "20%", height: "12.5%" }}>John Jay</div>

      {/* Live library heroes (Butler + Uris + NoCo): each with its own availability ring. */}
      {renderHeroes(libsByCampus("morningside"))}
    </div>
  );

  // East Campus: the real 116th–118th superblock EAST of Amsterdam Ave, drawn to match the
  // campus plan. Framed by W 118th / W 116th Streets (N/S) and Amsterdam Ave / Morningside
  // Drive (W/E), with Morningside Park's green beyond the Drive. The footprints sit on two
  // recessed plaza blocks so the gaps between them read as paved paths. Lehman (SIPA /
  // International Affairs) is the lone live hero, holding the NW corner. Keeps the shared
  // muted paper theme (base `.cb`, labels shown like Barnard) — only the layout is bespoke.
  // Scoped under `.east` so the other maps stay untouched.
  const eastMap = (
    <div className={`${B.mapWrap} ${B.east}`}>
      {/* Named streets (N/S) + avenues (W/E), with the park beyond Morningside Dr. */}
      <div className={`${B.street} ${B.streetT}`}><i /><span>W 118th St</span><i /></div>
      <div className={`${B.street} ${B.streetB}`}><i /><span>W 116th St</span><i /></div>
      <div className={`${B.ave} ${B.aveL}`}><span>Amsterdam Ave</span></div>
      <div className={`${B.ave} ${B.aveR}`} style={{ right: "9%" }}><span>Morningside Dr</span></div>
      <div className={`${B.zone} ${B.park}`} style={{ left: "auto", right: "0", width: "9%", top: 0, bottom: 0, height: "auto", borderRadius: 0 }}><span>Morningside Park</span></div>

      {/* Two recessed plaza blocks the footprints sit on (gaps become paved paths). Kept
          inside the Morningside-Dr avenue (right ~83%) so its label stays clear. */}
      <div className={B.eplaza} style={{ left: "8%", top: "7%", width: "74%", height: "43%" }} />
      <div className={B.eplaza} style={{ left: "8%", top: "52%", width: "74%", height: "41%" }} />

      {/* The Law Bridge (Revson Plaza) decking across Amsterdam on the west edge. */}
      <div className={B.bridge} style={{ left: "0%", top: "64%", width: "13%", height: "4.5%" }}><span>Law Bridge</span></div>

      {/* Casa Italiana — a tall, narrow footprint on the Amsterdam side below Lehman. The
          open space to its right is left as bare ground (no recessed court block). */}
      <div className={B.cb} style={{ left: "9.5%", top: "27%", width: "12%", height: "22%" }}>Casa Italiana</div>
      {/* East Campus residence — a clean rectangular block on the Morningside-Dr side (right
          edge pinned to the Drive). Sits BELOW the Social Work house, which caps the top-right
          corner of this column, so its label stays clear of the house + its hanging ring. */}
      <div className={B.cb} style={{ left: "58%", top: "30%", width: "23%", height: "20%" }}>East Campus</div>

      {/* SOUTH block: Jerome Greene Hall (Law School), Wien, Faculty House, President's House
          along the Morningside-Dr corner. The gap between Jerome Greene and Wien is bare ground. */}
      <div className={B.cb} style={{ left: "12%", top: "54%", width: "25%", height: "27%" }}>Jerome Greene Hall</div>
      <div className={B.cb} style={{ left: "51%", top: "54%", width: "13%", height: "27%" }}>Wien</div>
      <div className={B.cb} style={{ left: "66%", top: "54%", width: "15%", height: "11%" }}>Faculty House</div>
      <div className={B.cb} style={{ left: "66%", top: "69%", width: "15%", height: "12%" }}>President&rsquo;s House</div>

      {/* Live library hero: Lehman (International Affairs / SIPA), NW corner. */}
      {renderHeroes(libsByCampus("east-campus"))}
    </div>
  );

  const maps = [barnardMap, morningsideMap, eastMap];

  // ── The cards beneath each map: live summaries for the campus's libraries, or a quiet
  //    empty line when a campus has none yet. These slide in lockstep with the maps.
  //    The list is RANKED so the most actionable option is first — libraries with rooms
  //    free now (most free first), then open-but-full ones that free up soonest, then
  //    closed, then still-loading. The map rings keep their fixed campus positions; only
  //    this list reorders, so the top card (the most visible in the scroll strip) is
  //    always the best current bet.
  const cardGroup = (l: LibStat) =>
    l.pending ? 3 : l.free > 0 ? 0 : l.nextFree != null ? 1 : 2;
  const renderCards = (campusLibs: LibStat[]) =>
    campusLibs.length === 0 ? (
      <p className={B.emptyCards}>No live libraries here yet</p>
    ) : (
      [...campusLibs]
        .sort((a, b) => {
          const ga = cardGroup(a), gb = cardGroup(b);
          if (ga !== gb) return ga - gb;
          if (ga === 0) return b.free - a.free; // more rooms free first
          if (ga === 1) return (a.nextFree ?? 0) - (b.nextFree ?? 0); // frees up soonest first
          return 0; // closed / pending keep their given order
        })
        .map(({ library, free, total, closed, pending, opensLabel, nextFreeLabel }) => {
        const { cls, color, word } = statusOf(free, total);
        const statusColor = pending || closed ? "var(--ink-soft)" : color;
        // When nothing's bookable now, lead with the answer to "so when CAN I?" — the
        // soonest a room opens up. Closed libraries already say when they reopen; a
        // not-yet-loaded library just says it's updating.
        const tail = pending
          ? "Updating…"
          : closed
            ? `Closed${opensLabel ? ` · opens ${opensLabel}` : ""}`
            : free === 0
              ? nextFreeLabel
                ? `Full ${whenLabel} · next free ${nextFreeLabel}`
                : `Fully booked ${whenLabel}`
              : `${word} ${whenLabel}`;
        return (
          <button key={library.slug} className={B.sumcard} onClick={() => onEnter(library)}>
            <div className={B.stat} style={{ background: pending || closed ? "var(--paper-2)" : `var(--${cls}-soft)` }}>
              <b style={{ color: statusColor }}>{pending ? "…" : closed ? "✕" : free}</b><em>OF {total}</em>
            </div>
            <div className={B.meta}>
              <h3>{library.name}</h3>
              <p>
                <span style={{ color: statusColor, fontWeight: 700 }}>{tail}</span>
              </p>
            </div>
            <div className={B.arrowcard}>
              <svg viewBox="0 0 24 24" fill="none"><path d="M9 6l6 6-6 6" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </div>
          </button>
        );
      })
    );
  // A library only cards on a panel if it has a map placement (hero). Social Work has no
  // East-Campus placement for now, so it drops out of the panel entirely — matching the plan.
  const cards = CAMPUSES.map((c) =>
    renderCards(libsByCampus(c).filter((l) => PLACEMENT[l.library.slug])),
  );

  return (
    <>
      <div className={`${B.brand} anim d1`}>
        <div className={B.mark}>
          <BookMark size={30} className={B.logo} />
          <h1>Stud<i>ii</i></h1>
        </div>
        {/* Location label tracks the campus you've swiped to. */}
        <div className={B.loc}>{CAMPUS_LABEL[CAMPUSES[idx]]}</div>
      </div>

      {/* Shared date + time controls — scrub to see every library at that moment.
          These stay FIXED above all three campuses (they drive the live Morningside map). */}
      <div className={`${B.maptime} anim d2`}>
        <DateChips dateKeys={time.dateKeys} activeIdx={time.dateIdx} onSelect={time.onSelectDate} compact />
        <TimeBar
          compact
          freeAt={time.freeAt}
          total={time.total}
          totalAt={time.totalAt}
          selMin={time.selMin}
          onChange={time.onScrub}
          isToday={time.dateIdx === 0}
          nowMin={time.nowMin}
          live={time.live}
          onNow={time.onNow}
          nextFree={time.nextFree}
          onJump={time.onJump}
          open={time.open}
          axisStart={time.axisStart}
          axisEnd={time.axisEnd}
        />
        {/* Preselect the booking length BEFORE opening a library — every ring, card, and
            the detail floor plan recompute off this choice. Sits under the scrubber. */}
        <DurationToggle value={duration.value} onChange={duration.onChange} compact />
      </div>

      {/* Swipeable carousel. The maps and the cards are two tracks that slide in sync,
          so the page dots can sit between them — right under the map, always visible. */}
      <div className={`${B.carousel} anim d3`} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
        <div className={`${B.viewport} ${B.mapView}`}>
          <div className={B.track} style={shift}>
            {maps.map((scene, i) => (
              // `inert` on off-screen campuses keeps their hero/card buttons out of the tab
              // order (aria-hidden alone leaves focusable descendants reachable).
              <div className={B.panel} key={CAMPUSES[i]} aria-hidden={i !== idx} inert={i !== idx}>{scene}</div>
            ))}
          </div>

          {/* Tall, skinny, low-opacity edge arrows — subtle hints that more campuses sit
              left (Barnard) and right (East Campus). Tappable; each hides at its end. */}
          {idx > 0 && (
            <button className={`${B.arrow} ${B.arrowL}`} onClick={() => go(idx - 1)} aria-label={`Go to ${CAMPUS_LABEL[CAMPUSES[idx - 1]]}`}>
              <svg viewBox="0 0 12 48" fill="none"><path d="M9 4 L3 24 L9 44" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </button>
          )}
          {idx < CAMPUSES.length - 1 && (
            <button className={`${B.arrow} ${B.arrowR}`} onClick={() => go(idx + 1)} aria-label={`Go to ${CAMPUS_LABEL[CAMPUSES[idx + 1]]}`}>
              <svg viewBox="0 0 12 48" fill="none"><path d="M3 4 L9 24 L3 44" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </button>
          )}
        </div>

        {/* Which of the three campuses you're on (active one stretches into a pill). */}
        <div className={B.dots}>
          {CAMPUSES.map((c, i) => (
            <button
              key={c}
              className={`${B.dot} ${i === idx ? B.dotOn : ""}`}
              onClick={() => go(i)}
              aria-label={`Go to ${CAMPUS_LABEL[c]}`}
              aria-current={i === idx}
            />
          ))}
        </div>

        <div className={`${B.viewport} ${B.cardsView}`}>
          <div className={B.track} style={shift}>
            {cards.map((scene, i) => (
              <div className={`${B.panel} ${B.cardPanel}`} key={CAMPUSES[i]} aria-hidden={i !== idx} inert={i !== idx}>
                <div className={B.cards}>{scene}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
