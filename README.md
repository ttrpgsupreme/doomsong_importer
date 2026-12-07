# Doomsong Importer

> [!IMPORTANT]
> ## AI disclosure
> OpenAI Codex assisted with writing and testing this module and drafting its documentation. The importer uses PDF.js and code written for the books’ layouts to extract content from PDFs supplied by the GM. It runs without an AI service. The release bundles no book PDFs, passages, or artwork. Extracted content is saved in your Foundry world.

A Foundry VTT v14+ module for the Doomsong system. It imports content from the core rulebook, *Lord Have Mercy Upon Us*, the Map of the Plaguescape, and the illustrated Calendar of Painyme wheel.

## Install

In Foundry Setup, open **Add-on Modules → Install Module**, then paste the [release manifest](https://github.com/ttrpgsupreme/doomsong_importer/releases/latest/download/module.json) into the **Manifest URL** field. For a local install, place this repository in your Foundry user data directory as `Data/modules/doomsong_importer`.

Before a book import, the review shows which packs will be created or checked for updates, how many selected chapter journals already exist, and any locked packs or missing dependencies detected. After an import, the results list each phase. Use **Retry failed selections** in the same importer window after correcting an error. The retry uses the original selections and reruns failed phases plus any affected cross-references.

The core and adventure importers identify the books by their chapter bookmarks. PDFs can have different total page counts. Keep the chapter bookmarks intact. Map crops and some structured imports still expect the published layout and page positions.

## Import the core rulebook

1. Open a Doomsong world and enable **Doomsong Importer** in **Manage Modules**.
2. Go to **Configure Settings → Module Settings → Doomsong Core Import** and click **Open Importer**. Select your core rulebook PDF and click **Upload PDF**.
3. Select the chapters and compendiums you want, then click **Import selected content**. Find the packs under **Compendium Packs → Doomsong Core**. Open journals and NPCs there or use Foundry's **Import Entry** command to copy them into your world. Drag items from their compendium onto a character sheet.

The importer stores the core PDF as a file in the world's data folder. Anyone who can reach the Foundry file URL can open it. **Open reader** and the journal's source links open a floating, resizable PDF reader in Foundry. The reader loads PDF data on demand when the server supports byte-range requests. Click **×** to close the reader or **Minimize** to keep it ready for quick reopening. Use **Pop out** to open the current page in a separate browser window.

If your host aborts a core upload, put the PDF in Foundry’s data storage through your host’s file manager. In the core importer, choose **Browse server PDFs** or paste the Foundry data path, then click **Use server PDF**. The importer validates the book and reads it in place.

As GM, choose **Show this page only** in the floating reader to send an image of the current page to one player or all connected players. The image window contains just that page. In the core reader, **Open book for players** opens the navigable core PDF at the current page.

The core rulebook journals contain editable text grouped by the book's bookmarks. Each source page has a link to its original layout. Tables and illustrated layouts are converted from the PDF text layer, so consult the PDF for their visual structure and symbols. Rerunning a chapter import adds missing text pages to existing compendium journals and preserves edits to existing pages.

Each imported chapter starts with **Chapter Contents**, which links to the editable journal pages and the original PDF. Long chapters such as Guilds & Characters, Heresy, Important Characters, Denizens, and Profane Relics are divided into named sections. Rerun those chapters to reorganize previously generated pages. Existing long pages with edits or embedded illustrations are preserved in place. Adventure location pages link to their imported scenes and local roll tables beside the grid reference. The Liceborn roster and Random Loot chart retain their printed table layouts in the adventure journals.

Rerun selected chapter imports to refresh generated journal text. The importer suppresses stray adventure encounter-strip numbers, repairs repeated or broken text in common layouts, and keeps the Example Effects cards and Bultchways abscess exit grid in readable tables. Journal pages that differ from the previously generated text keep their edits.

Select **Include major illustrations in journal text** in either importer to embed illustrations and maps beside their source-page headings in editable journals. The importer saves these images as WebP files in your world and skips small decorations and full-page background images. You can run it again to add illustrations to previously imported chapters.

**Life Path and occult vow roll tables** imports Origin, the heresy zodiacs, numbered branches, and occult vows as native RollTables. Results link to the next table where the source identifies it, or to the relevant PDF page. Use the printed rules for choices, Doomcoin branches, and tracking unique results. **Check and damage reference journal** adds editable lookups for Special Checks, Damage, Example Effects, and the Phlegethary firebomb. The Phlegethary ability links to that lookup when both are imported.

Importing the core roll tables adds **Roll Up a Doomsong Character** to the world’s Macro Directory. Run it with the core PDF uploaded. The macro automatically rolls Origin, chooses branches, follows the printed Paths boxes, and creates a player actor without prompting. It sets the birth name, traits, defining trait, goal, and recognized stat, XP, gear, and ability changes. Each copy of a rolled gear item appears on the character sheet. The biography records each roll with links to the source, including narrative effects and any item names the importer could not resolve. If the source text does not yield a continuation, the macro rolls a Guild motive and records the fallback.

**Doomsong Bestiary** contains NPC actors for full statblocks, limited beasts and familiars, and the patron-specific husk variants. The import fills toughness, footing, traits, passive abilities, and actions by Act, including inherited moves for variants. Both actor importers fill empty Wants and Hates fields from the books’ labels and add a **Book Description** section to Notes where matching prose is available. Rerunning the import can refresh an unedited generated description while preserving other notes. Source links open the original statblock.

With **Use PDF artwork for items and creatures** selected, 78 of the 105 bestiary entries can receive portraits from the rulebook. Related creatures share an illustration when the book provides one for their family. Entries without a suitable illustration use Foundry's default portrait. Rerun the bestiary import to fill default portraits in an existing pack. Custom portraits are preserved.

The compendiums start with GM-only access. Run the importer again to add chapters or restore missing entries. Existing actor and item entries retain their edits. If the core PDF is already uploaded, the importer can reuse it.

| Item compendium | Contents |
| --- | --- |
| **Doomsong Equipment** | 53 entries from the core book's weapon and armour examples, coinpurses, consumables, and alchemical substances. |
| **Doomsong Abilities** | 45 standard abilities, with level text stored on a single item per ability. |
| **Doomsong Occult Abilities** | 71 abilities in shared and patron folders, with level text where applicable. |

Item notes link back to the source page. The artwork option also crops item illustrations and patron emblems into icons stored in your world's data folder. Entries without an individual illustration use shared category or patron artwork. Run the item import again to fill existing default icons. Your custom item images are preserved.

## Import Lord Have Mercy Upon Us

1. Go to **Configure Settings → Module Settings → Doomsong Lord Have Mercy Upon Us Import** and click **Open Importer**. Both book settings open the same window. Use the **Book** selector to switch between them.
2. Select your *Lord Have Mercy Upon Us* PDF and click **Load private PDF**. Then select chapters or regions and click **Import selected content**.
3. Find the adventure's journal and **Location Scenes** compendiums under **Compendium Packs → Lord Have Mercy Upon Us**. Use Foundry's **Import Entry** command to copy a location scene into your world.

The adventure PDF stays in the GM’s browser storage. Select the file again when using a different browser or GM account, or after clearing browser data. Adventure source links open the private PDF in the reader. If an older importer uploaded the adventure PDF, remove that server copy through your Foundry host’s file manager. Generated map and journal images still use Foundry file storage and can be opened by anyone with their direct URLs.

Adventure journals contain editable source text. The regional journals include separate pages for locations and store their published grid references.

With **Create the location scene compendium** checked, the importer crops 70 maps from your adventure PDF, including the Crossroads, the Bultchways, and both Leech Market layouts. Scenes are gridless and grouped by region. With **Add location pins to the GM Plaguescape map** checked, the importer adds 49 pins. Each pin opens a private world journal with links to location text, area scenes, and available roll tables. The pin option imports the regional journals it needs. Reruns restore missing entries and preserve existing scene and pin edits.

If a selected import fails, the importer reports the affected compendium and continues with the remaining selections. Retry the failed selections after correcting the reported error.

| Adventure compendium | Contents |
| --- | --- |
| **Adventure Roll Tables** | 141 tables covering opening sessions, regional and location encounters, loot, Dark Omens, cures, weather, visitors, Bultchways passages and exits, and location events such as the Mad Baker’s activity and mood. Tables with ambiguous printed ranges remain in the source journals. |
| **Important Characters and Denizens** | 63 NPCs with toughness, footing, traits, passive abilities, and actions under their printed Acts where the chart can be decoded. Conditional actions such as Father Plague’s totem variants carry a label. Upload the core book to resolve shared action blocks. Rerunning the importer fills empty action lists on existing compendium NPCs. Source links open the illustrated charts. |
| **Adventure Abilities** | 20 abilities with editable levels. |
| **Profane Relics and Warding Items** | 20 gear entries covering the named portable relics, blessing stones, and warding items. |

Open **Roll Tables and Scenes** or **Roll Tables** in an imported chapter to find its compendium links. In the chapter containing Dark Omens, use **Roll Dark Omens** to whisper a result to the GM. The world tracks previous omens and advances to the next table when a result repeats.

**Quest and Totem Tracker** imports 22 printed objectives across three editable journal pages. Update the status and notes columns during play. The totem page links to the location and cleansing rules.

## Import the Map of the Plaguescape

1. Go to **Configure Settings → Module Settings → Plaguescape Scenes** and click **Open Map Importer**.
2. Select the single-page **Map of the Plaguescape** PDF and click **Create GM and player scenes**.

**The Plaguescape** appears in player navigation. **The Plaguescape (GM)** stays hidden from player navigation and receives the adventure pins. Both are gridless world scenes and share one WebP background with the labels printed on the map. The importer leaves the active scene alone. Run it again to restore a missing scene without overwriting the other scene's edits.

## Import the Calendar of Painyme

Open **Configure Settings → Module Settings → Painyme Calendar Import** and select the 44-page PDF. In **Compendium Packs → Calendar of Painyme**, **Painyme Journals** contains the wheel, daily readings, weekly readings, inline illustrations, PDF source links, and readable weather tables. **Painyme Weather** contains the same 16 weather tables as native Foundry RollTables.

## Calendar at the table

Enable **Configure Settings → Doomsong Importer → Enable the Painyme calendar**, reload, then click the calendar icon under **Token Controls** on the left. The calendar follows Foundry world time and shows the sign, season, and moon. Players can browse freely. GMs can advance time, align the date with an existing Painyme Simple Calendar, and create dated journal notes. Share individual notes through their Foundry ownership settings.

Run **Painyme Calendar Import** with your Calendar of Painyme PDF to add the illustrated wheel, 80 daily readings, 16 weekly readings, and one native d6 weather table for each sign to the dedicated calendar compendiums. Rerun the importer to add these to a world with an existing calendar. The calendar displays readings and opens tables for users with observer access to the respective compendiums. GMs can click **Roll weather** for the selected date to draw a result in chat. The clock and moon display work without a PDF. The importer stores your calendar PDF in Foundry data for journal source links. Anyone with the direct file URL can open it.

### Session logs and GM location briefs

**Open session log** opens or creates one private journal per Painyme date in the world’s **Session Log** folder. The journal starts with sections for party and location, events, discoveries, and next steps. **Roll weather** posts to chat and records the weather for the selected date. It stays active on subsequent dates until the GM ends it or rolls new weather. **Continue weather** records that it lasted another day. The GM interprets any ending condition in the result. **Roll event privately** sends the roll to GM chat and logs it. Use **Reveal** to share the latest event result with players while the calendar is open. Event tables come from world RollTables the GM owns and imported adventure event tables.

Rerun **Add location pins to the GM Plaguescape map** to give existing importer pins a **Location Brief**. The brief includes the region and grid reference, an excerpt of the location journal, links to the scene and local tables, and a separate **GM Notes** page. Existing pin positions, custom page targets, and edited notes are preserved.

In a GM map pin’s location brief, **Open location scene** opens the map on the GM’s canvas. It imports the scene from the adventure compendium on first use and reopens the world copy on later clicks. **Record visit** links the location to today’s Session Log. **Last visited** returns to the most recent dated entry for that location. Where the location has a linked encounter table, **Roll local encounter** rolls privately and lets the GM record the result or record and reveal it. Refresh existing pin briefs by rerunning the GM pin setup.
