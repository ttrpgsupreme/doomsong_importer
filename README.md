# Doomsong Importer

A Foundry VTT v14+ module for the Doomsong system. It imports the 307-page core rulebook from a GM-supplied PDF.

## Install

In Foundry Setup, open **Add-on Modules → Install Module**, then paste the [release manifest](https://github.com/ttrpgsupreme/doomsong_importer/releases/latest/download/module.json) into the **Manifest URL** field. For a local install, place this repository in your Foundry user data directory as `Data/modules/doomsong_importer`.

## Import the core rulebook

1. Open a Doomsong world and enable **Doomsong Importer** in **Manage Modules**.
2. In the **Journal Entries** sidebar, click **Doomsong Importer**. Select your core rulebook PDF and click **Upload PDF**.
3. Select chapters and item compendiums, then click **Import selected content**. Find them in the **Compendium Packs** sidebar. Open journals there or use Foundry's **Import Entry** command to copy them into your world journals. Drag items from their compendium onto a character sheet.

The importer stores one PDF in the world's data folder. **Open reader** displays the full book in Foundry's built-in PDF.js reader. Each chapter journal contains links to the chapter and its bookmarked sections. The PDF reader preserves the printed layout, artwork, bookmarks, links, and search. The journal pages are editable text indexes.

The compendiums start with GM-only access. Run the importer again to add chapters or restore missing entries. It skips existing compendium entries so edits survive a rerun. If the core PDF is already uploaded, use the same importer to add the item packs.

| Item compendium | Contents |
| --- | --- |
| **Doomsong Equipment** | 53 entries from the core book's weapon and armour examples, coinpurses, consumables, and alchemical substances. |
| **Doomsong Abilities** | 45 standard abilities, with level text stored on a single item per ability. |
| **Doomsong Occult Abilities** | 71 abilities in shared and patron folders, with level text where applicable. |

Item notes link back to the source page. The PDF reader also contains equipment properties, profound materials, patron rules, and tables referenced by item descriptions.

The module contains no PDF or book artwork. Maps and supplements are outside this first release.
