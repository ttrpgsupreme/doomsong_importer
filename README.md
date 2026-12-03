# Doomsong Importer

A Foundry VTT v14+ module for the Doomsong system. It imports the core rulebook, *Lord Have Mercy Upon Us*, and the Map of the Plaguescape from GM-supplied PDFs.

## Install

In Foundry Setup, open **Add-on Modules → Install Module**, then paste the [release manifest](https://github.com/ttrpgsupreme/doomsong_importer/releases/latest/download/module.json) into the **Manifest URL** field. For a local install, place this repository in your Foundry user data directory as `Data/modules/doomsong_importer`.

## Import the core rulebook

1. Open a Doomsong world and enable **Doomsong Importer** in **Manage Modules**.
2. Go to **Configure Settings → Module Settings → Doomsong Core Import** and click **Open Importer**. Select your core rulebook PDF and click **Upload PDF**.
3. Select chapters, the bestiary, or item compendiums, then click **Import selected content**. Find the packs under **Compendium Packs → Doomsong Core**. Open journals and NPCs there or use Foundry's **Import Entry** command to copy them into your world. Drag items from their compendium onto a character sheet.

The importer stores uploaded PDFs in the world's data folder. **Open reader** and the journal's source links open a floating, resizable PDF reader in Foundry. The reader loads PDF data on demand when the server supports byte-range requests. Closing with the window's **×** minimizes it for quick reopening. Use **Pop out** to open the current page in a separate browser window.

As GM, click **Show Players** in the floating reader and choose one connected player or **All connected players**. Foundry opens the same uploaded book on the current page for those players. They can then navigate the PDF in their reader.

The core rulebook journals contain editable text grouped by the book's bookmarks. Each source page has a link to its original layout. Tables and illustrated layouts are converted from the PDF text layer, so consult the PDF for their visual structure and symbols. Rerunning a chapter import adds missing text pages to existing compendium journals and preserves edits to existing pages.

Click **Format journal compendiums** in either book importer to tidy HTML journal pages already in the core and adventure packs. It makes source-page links easier to spot, emphasizes entries such as ability levels, and turns recognizable roll results into tables. It preserves existing text and links and can be run again safely.

**Doomsong Bestiary** contains NPC actors for full statblocks, limited beasts and familiars, and the patron-specific husk variants. The import fills toughness, footing, traits, passive abilities, and actions by Act, including inherited moves for variants. Source links open the original statblock.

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
2. Upload the 348-page *Lord Have Mercy Upon Us* PDF, select chapters or regions, and click **Import selected content**.
3. Find the adventure's journal and **Location Scenes** compendiums under **Compendium Packs → Lord Have Mercy Upon Us**. Use Foundry's **Import Entry** command to copy a location scene into your world.

Adventure journals contain editable source text and links back to the PDF. The regional journals include separate pages for locations and store their published grid references.

With **Create the location scene compendium** checked, the importer crops 61 maps from your adventure PDF and preserves their printed numbered markers. Scenes are gridless and grouped by region. With **Add location pins to the GM Plaguescape map** checked, the importer adds 49 pins. Each pin opens a private world journal that links to the location's text and any imported floor or area scenes. The pin option imports the regional journals it needs. Reruns restore missing entries and preserve existing scene and pin edits.

## Import the Map of the Plaguescape

1. Go to **Configure Settings → Module Settings → Plaguescape Scenes** and click **Open Map Importer**.
2. Select the single-page **Map of the Plaguescape** PDF and click **Create GM and player scenes**.

**The Plaguescape** appears in player navigation. **The Plaguescape (GM)** stays hidden from player navigation and receives the adventure pins. Both are gridless world scenes and share one WebP background with the labels printed on the map. The importer leaves the active scene alone. Run it again to restore a missing scene without overwriting the other scene's edits.

The module ships without PDFs or book artwork. Imports read your local PDFs and store the generated assets in your Foundry world.
