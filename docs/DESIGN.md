# Design specification: NFSkills

Design concept: Cinematic Human Stories. Approved: theme 01 Cinematic Luxury, typography 01 Cinematic Editorial. This file is the shared reference for design and development.

## Idea

The page is a screening, not a testimonials page. Dark room, one warm light source, films on every wall. Interface text is quiet and small; headlines are large and set in Playfair. Gold is light: it marks what is playing, focused or active, and is never used as decoration or as a large fill except on the primary button.

## Logo

The supplied artwork, `public/branding/nfskills-original.png`, is shown exactly as it is: full colour on its own white disc, never traced, redrawn, recoloured, simplified or given effects. The only changes allowed are proportional downscaling and a circular clip that hides the black corners outside the teal ring. Its orange and navy stay inside the logo; the interface palette does not change.

- Navigation: the badge at 52px in the 72px bar (44px on phones), with "NFSkills" beside it in ivory. The link's name is "NFSkills" and the image is decorative.
- Footer: the badge at 96px. Favicon and touch icon: the complete logo, scaled down.
- `npm run brand` makes the small copies.

## Opening

A 14.3 second 3D studio-logo opening over the hero, on obsidian, without sound. Palette: obsidian, ivory, champagne; the logo's own colours appear only in the logo. Timings are in `src/animations/tokens.ts` (`speed` scales the whole run), the camera in `src/animations/opening/camera.ts`.

### Phases

| Seconds | Beat |
|---|---|
| 0 to 4.5 | **Rush.** Nine films fill the screen in turn, each flying up over the one before and throwing a shadow on it, with a push-in and a radial stretch that gathers with speed. Slots: 0.9, 0.75, 0.65, 0.55, 0.47, 0.4, 0.33, 0.27, 0.18s. Three blurred hero phrases drift past faintly, one at a time: "Every Experience" (0.4 to 1.8), "Hear It From Them." (1.85 to 3.15), "Real people." (3.2 to 4.4). |
| 4.35 to 4.95 | The last film fades and proves to be the end wall of a well: the stem of the F. |
| 4.5 to 8.6 | **Inside.** The camera glides between tall film walls, from the F's stem to the crossing of the swoosh (poses at 4.5, 5.6, 6.5, 7.4, 8.2), then rises out (8.6). At least two walls with different films and the floor stay in view. Shallow focus. |
| 9.05 to 10.15 | **Close steep view** low over the plate, deep wells below. All of the lettering is in frame, with the plate's edge above and beside it. |
| 10.65 to 12.15 | **Diagonal.** The whole plate, rim and all, seen at a slant with every film playing. |
| 12.15 to 12.85 | **Settle.** The camera comes front-on and the wells close up flush (depth 88 falling to 0). Each well's films merge into one (8.2 to 10.85). From 12.35 the plate turns white, the rim turns teal and the films give way to the artwork's colours. |
| 12.85 to 13.3 | The supplied image itself fades in over the rendering, aligned to the pixel, and rests. |
| 13.3 to 14.3 | **Handover.** That image moves to the large hero badge (or the navigation badge where the hero has none) as the hero appears. There is only ever one badge on screen. |

### Look

- **Plate.** A round satin plate of finely brushed champagne bronze with a rounded champagne rim, the logo's shapes cut into it as deep wells. Curves are smooth and corners true; each mouth has a small bevel that catches the light. The brushing keeps the same fineness on screen at any distance, so it neither shimmers nor reads as wood grain.
- **Walls** play films, a different one per stretch, shaded where they meet the floor, with light from the facing film.
- **Floor.** Dark and polished, mirroring the walls, softer with distance and barely rippled.
- **Lens.** Lit in linear light with filmic toning, restrained bloom, shallow focus among the walls, motion blur by frame accumulation, light vignette and grain, dust motes tinted by the films. All of it lets go as the artwork takes over, so the logo's colours are exact.
- No red field, boxed steel letters, comic pages, lens flares, flashes or hard strobing.

The temporary shapes are traced from the artwork; the finished logo is always the artwork.

### Size on screen

The rush and the flight between the walls fill the screen. From there the logo is framed with space around it; the values are named under `openingTokens.frame` in `tokens.ts`.

| | from 768px wide | narrower |
|---|---|---|
| Flat logo | 50% of the shorter side, at most 460px | 62%, at most 460px |
| Close view: the lettering and plate edge fit within | 86% of width, 80% of height | 90%, 70% |
| Diagonal: the whole plate fits within | 90% of width, 67% of height | 79% of width, 68% of height |

### When it plays

Every arrival at the home page and every reload of it, from any scroll position; a reload with a section `#` link plays too, then starts at the top. It does not play with reduced motion, on a film's own link, on first arrival with a `#` link, on going back or forward, or without WebGL 2. Nothing done within the page starts it, except the replay button beside the wall's pause button.

"Skip intro" is visible from the first moment. A click, key, wheel, touch or scroll also ends it without being swallowed (a scroll position the browser itself restores in the first 1.5s is undone instead). If 3D is not ready within 2.5s, the graphics context is lost, something fails to load, or the lowest quality still cannot keep up, the visitor gets the finished hero.

The hero badge is about 37% of the screen height on the right from 1024px wide, 104px above the label on tall narrow screens, and absent where the screen is too short.

## Tokens

| Token | Value | Use |
|---|---|---|
| `--obsidian` | #080808 | page |
| `--carbon` | #121212 | raised surfaces, alternate sections |
| `--ivory` | #F5F1E8 | main text |
| `--gold` | #C6A477 | active, focus, primary button |
| `--grey` | #929292 | secondary text (6:1 on obsidian) |
| `--line` | #292929 | hairlines |

Radius: 4px on media, 999px on round icon controls, 2px on buttons. No large-radius cards, glass panels, neon or glowing borders. Shadows only under the open player.

Spacing scale: 4, 8, 12, 16, 24, 32, 48, 64, 96, 144, 208. Section padding `clamp(80px, 12vw, 208px)`. Gutter `clamp(16px, 4vw, 72px)`. Content max 1680px. Grid: 12 columns from 1024px, 8 from 640px, 4 below.

## Type

- Playfair Display: hero, section headings, quotations. Weight 400 to 500, tracking -0.02em, line-height 1.0 to 1.08. One italic word or phrase per heading, in ivory. Only the hero italic is gold.
- Space Grotesk: card titles, numerals, timecodes (tabular numerals).
- Manrope: body, buttons, navigation.
- Hero `clamp(2.75rem, 7.6vw, 7.5rem)`; section `clamp(2.25rem, 5vw, 4.75rem)`; card title `clamp(1.125rem, 1.4vw, 1.5rem)`; body `clamp(1rem, 1.1vw, 1.125rem)` at 1.6; support 14 to 16px; labels at least 12px.
- Small uppercase labels: hero only. Other sections open directly with their heading.
- Self-host all fonts as latin subsets. Preload Playfair regular and Manrope.

## Motion

Tokens live in one TypeScript file and are mirrored as CSS variables: micro 200ms, standard 350ms, reveal 600ms, cinematic 1100ms, `cubic-bezier(.22,1,.36,1)`. Marquee speeds in px/s are configurable.

Rules: headlines reveal by masked words, once. Everything is visible without JavaScript animation. No bounce or spin. All loops have a visible pause control. Reduced motion gives static compositions, instant changes and no autoplay previews.

## Sections, each with its own composition

1. **Navigation.** Logo badge and name at left. Transparent over the hero, then a compact obsidian bar with a hairline. Gold underline slides to the active section. Mobile: full-screen menu with large Playfair links.
2. **Hero.** 100svh. Three rows of films fill the entire background and are tilted slightly in perspective (about rotateX 8deg, rotateZ -4deg), mixing 9:16, 16:9 and 1:1 at equal row height. Rows move left, right, left at different speeds. A radial scrim keeps text at AA contrast; films stay clearly visible at the edges. Text sits bottom-left, not centred: label, headline, "Hear it from them." as a smaller italic line, description, two buttons. Pause control bottom-right. Cursor moves a soft warm spotlight and shifts the wall by at most 12px. Mobile: rows stay, no tilt. Below 1024px only the band behind the text is dimmed (70% obsidian), so all rows stay recognisable.
3. **Featured.** Film spans columns 1 to 8 and bleeds off the left edge; text in columns 9 to 12, bottom aligned, with a hairline and timecode. Large round play button in the lower-left of the film.
4. **Review wall.** Asymmetric grid with dense placement; tile span depends on orientation and featured status, so any mix of films works. True aspect ratios. Title and details sit under the film, not on it. Filters are a text row with a sliding gold underline; Flip rearranges the tiles.
5. **Reels.** Carbon background. Centred 9:16 player at up to 80svh, neighbours peeking dimmed on desktop, segmented progress on top, information at left and controls at right on desktop. Below 1024px: full-width player carrying only the progress segments and play button, with the other controls in one row beneath it. Swipe only inside the player.
6. **Carousel.** Full-bleed strip with no heading block beyond one line; mixed sizes on a shared baseline, constant drift right to left, draggable, previous, next and pause controls.
7. **Scroll storytelling.** Desktop: sticky film on the right (columns 6 to 12), text steps at left with a thin vertical progress line. Films change with a clip-path wipe. CSS sticky only; no pinning and no scroll hijack. Mobile: stacked film and text pairs.
8. **Quotations.** One quotation at a time, very large italic Playfair, with attribution and a link to its film. Hidden without real quotations.
9. **Numbers.** Oversized numerals split by hairlines, computed from non-placeholder data only. Hidden when empty.
10. **Closing.** Posters assemble into an arch-like mosaic around the headline as it scrolls into view.
11. **Footer.** Hairline, brand, description, links. Items without real data are not rendered.

## Player

A card expands from its own position into the player and returns to it on close. The surroundings fade to solid obsidian, so no page text or button reads through. Information sits beside the film on desktop and below it on mobile. Custom controls: play, seek, time, mute, captions when present, fullscreen, share, previous, next, close.

## Content rules

No invented names, quotations, ratings or numbers. Placeholder films are abstract light studies with a visible "Placeholder" mark, never people. Missing fields are omitted, not filled in.
