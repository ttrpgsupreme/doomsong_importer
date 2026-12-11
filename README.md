# Doomsong Importer

> [!IMPORTANT]
> ## AI disclosure
> OpenAI Codex assisted with writing and testing this module and drafting its documentation. The importer uses PDF.js and code written for the books’ layouts to extract content from PDFs supplied by the GM. It runs without an AI service. The release bundles no book PDFs, passages, or artwork. Extracted content is saved in your Foundry world.

A Foundry VTT v14+ importer for the `doomsong-rpg` system. It builds the Doomsong compendium folder from the core rulebook and *Lord Have Mercy Upon Us* PDFs.

## Install and import

1. In Foundry Setup, open **Add-on Modules → Install Module** and paste the [release manifest](https://github.com/ttrpgsupreme/doomsong_importer/releases/latest/download/module.json) into **Manifest URL**.
2. Enable **Doomsong Importer** in a `doomsong-rpg` world. Go to **Configure Settings → Module Settings → Doomsong Import**.
3. Under **Source PDFs**, select both books and click **Import Doomsong**. For any PDF already on the server, expand **Use a PDF from Foundry storage** in its row, then click **Browse Files** or enter its data path. The importer validates the books by their bookmarks and reads their published layouts.
4. Open **Compendium Packs → Doomsong**. Run the import again to restore missing entries. The importer preserves existing documents and their links.

For PDFs with missing or altered bookmarks, enable **Skip PDF bookmark checks** before importing. The importer still relies on the books’ printed layouts, including the adventure map pages.

Enable **Skip content that fails to extract** to keep importing when a PDF section is unreadable. The importer lists what it skipped at the end. Some sections, such as a set of item entries that shares a layout, are checked and skipped together. Errors opening or uploading a source PDF or writing a compendium still stop the affected import.

The core PDF is stored in the world or read from the server path you select. A local adventure PDF stays in the GM’s browser storage and must be selected again in another browser or account. Server PDFs are read in place, and access to their URLs follows your Foundry storage permissions. The adventure links in the importer open the floating reader for the GM.

The importer uses the reference catalog’s built-in Foundry icons for matching entries and roll results. It builds the compendium banners, Bestiary portraits, framed map tokens, and welcome scene from the supplied PDFs and saves the images in the world’s data folder. Some compositions are approximations of the published digital artwork. Rerun **Import Doomsong** to refresh earlier importer artwork and fill missing icons. Existing custom artwork is preserved.

## Compendium layout

Foundry uses separate packs for different document types. Both books populate the same **Doomsong** folder and the same ten packs. The supplied `doomsong-content` module serves as a development reference. The importer works directly from your PDFs, without requiring that module or its data files.

| Compendium | Core and campaign entries |
| --- | ---: |
| Equipment | 84 |
| Traits | 87 |
| Conditions & Injuries | 46 |
| Abilities | 64 |
| Occult Abilities | 79 |
| The Traitor Gods | 2 journals |
| Tables | 46 |
| Bestiary | 177 |
| Scenes | 1 Welcome scene |
| Adventures | 1 Plaguescape adventure |

The importer arranges the packs and their folders in reference order. Foundry uses manual sorting for the catalog packs with multiple folders in the importing GM's client. Earlier importer packs still in **Doomsong** move to the top level of the Compendium sidebar with their contents and IDs intact.

### Import just The Plaguescape

Select the *Lord Have Mercy Upon Us* PDF and click **Prepare Plaguescape Map** in the same row. This prepares only **Doomsong → Adventures → The Plaguescape** and opens Foundry's adventure sheet. Click **Import Adventure** to bring in the overview, its linked location journal, and 70 gridless location scenes grouped by region. These include the Crossroads, the Bultchways, and both Leech Market layouts. Region and location pins open their journal pages, where available location-map links open scenes for the GM.

Run **Prepare Plaguescape Map** again to add missing scenes to an existing adventure in the compendium. These scenes are available the next time you use Foundry’s **Import Adventure**.

### Fill the Doomsong system calendar

Select the calendar PDF in the **Calendar of Painyme** row and click **Load Calendar Data**. This fills the system’s built-in calendar with 16 weeks of signs and weather, 80 days of readings, and the four seasonal holy days. Importing the campaign or preparing its map also adds the Leech Market’s weekly route. Calendar data is stored in the world and uses the system’s existing widget.

### Import Patreon Annual Vol. 1

In **Doomsong Import**, choose the *Doomsong Patreon Annual Vol. 1* PDF or browse for a copy already in Foundry storage, then click **Import Patreon Annual**. This works independently of the core and campaign imports.

Open **Compendium Packs → Patreon Annual Vol. 1** for native **Bestiary**, **Equipment & Relics**, **Abilities**, and **Roll Tables** packs. The Bestiary has the Annual’s NPCs, including the adventure cast, with printed moves and traits. Equipment includes relics, regional gear, hexed meals, ossens, and the Spades and Boots results. Both equipment tables draw without replacement and link to their inventory items. Training and Discovery results link to the matching player abilities.

The **Adventures**, **Creature Templates**, **Character Options**, and **Heresy & Familiars** journals hold adventure maps, character-creation choices, and rules that need context. They link to the native documents and the printed PDF pages. Jorgen and Jollie Mab also use their base creature moves and abilities from the imported core Bestiary when available. The Annual’s specific moves and rulings are available from the Annual alone.

Rerun **Import Patreon Annual** to upgrade an earlier import. The importer preserves the old journal packs and their links in **Patreon Annual Vol. 1 Archive**. Edits on journal pages that remain in the active guides carry forward. The original tables retain their IDs and draw history.

The importer checks the printed contents and known chapter pages because this volume has no PDF bookmarks. A local PDF stays in the GM’s browser storage. Use the same browser or select a PDF already in Foundry storage to open the journal’s source links. Rerun the import to restore missing journal pages, tables, or skipped artwork while keeping existing journal edits.

### Use Life Paths from the character sheet

Run **Import Doomsong** to populate the system’s **Life Path** wizard for characters the GM or player owns. The importer reads the core paths and the adventure’s starting branches from the two PDFs and crops the Life Path illustrations from the core rulebook. The wizard rolls the tables, navigates between paths, and applies recognized rewards from the compendiums. Follow the imported instructions on the page for conditional or unusual effects that call for GM judgment.

### Set up a guild from the books

Run **Import Doomsong** to add **The Talon** and **The Gravediggers’ Guild** to the Doomsong system’s guild preset selector. Create a Guild actor and choose a preset under **Members**, or use **Notes** on an existing guild. The presets fill in the purpose, hierarchy, roster, steady supply, and starting gear from the books.

To include the Gravediggers’ employment contract, select the separate **Doomsong Guild Sheets** PDF and click **Load Guild Contract** before applying their preset. The importer saves the extracted contract in the world for future use.

### Track the Plague Totems

Run **Import Doomsong** or **Prepare Plaguescape Map** with *Lord Have Mercy Upon Us* to add **The Plague Totems** to the GM’s date bar. The importer reads the seven totems, cleansing rituals, prophecies, and consequences from the adventure PDF and crops the seven illustrations from the totem chart. Doomsong tracks who holds each totem and puts the finale on the calendar after all seven are cleansed. Rerunning the importer adds missing images and preserves the world’s tracker progress.

Use the full import to populate the abilities awarded on first touch and to update the Father Plague entry in the Bestiary compendium. The system uses the tracker to select the appropriate actions and dice for that entry.

The reference’s names and folders guide the layout. Descriptions and results come from the PDFs. Some reference entries contain custom artwork, editorial copy, or automation the PDFs do not supply.

Players can observe the item, journal, and roll table packs by default. Bestiary, Scenes, and Adventures are GM-only by default.
