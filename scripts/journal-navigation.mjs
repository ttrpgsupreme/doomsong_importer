const chapterBreaks = {
  "Guilds & Characters": [
    [18, "Creating a Guild"], [22, "The Character Sheet"], [24, "Creating a Character"], [27, "Names"],
    [28, "Origin Paths"], [36, "Life Paths · Cotteburn Gaol to Waif"], [42, "Life Paths · Watchman to Burglar"],
    [52, "Life Paths · Phlegethary to Scholar"], [61, "Life Paths · Merchant to Priest"],
    [70, "Life Paths · Mask Maker to Broken"], [75, "Life Path Endings and Motives"], [79, "Join the Guild"]
  ],
  Heresy: [
    [157, "The Immortal’s Misbegotten Lineage"], [158, "The Immortal"], [159, "The Amortines"],
    [160, "Death’s Lineage"], [161, "Famine’s Lineage"], [162, "Conquest’s Lineage"], [163, "Pestilence’s Lineage"],
    [164, "Life’s Lineage"], [165, "Ecstasy’s Lineage"], [166, "Sleep’s Lineage"], [167, "Fortune’s Lineage"],
    [169, "Familiars"], [170, "Chance"], [172, "Feast"], [174, "Frenzy"], [176, "Honour"], [178, "Hope"],
    [180, "Justice"], [182, "Oblivion"], [184, "Panic"], [186, "Perception"], [188, "Rot"], [190, "Toil"], [192, "Voracity"]
  ],
  "Important Characters": [
    [230, "Father Plague"], [232, "The Lice Mother"], [233, "The Puppet-Man"], [234, "Allardyce"],
    [235, "Brother Malvern"], [236, "Entipathy Malice"], [238, "The Mad Baker"], [239, "Nachrony Malice"],
    [240, "Sinnflut"], [242, "Snip"], [244, "Theote Wallande and the Ranting Lord"], [246, "Troizel and Cresseid"]
  ],
  "Profane Relics": [[328, "Blessing Stones"], [330, "Dark Chalice and Esca Lure"],
    [331, "Iron Reliquary and Feast’s Blade"], [332, "Plague Shrines and Totems"],
    [334, "Poppet Dollies and Puppet-Man’s Chisels"], [336, "Silver Signacula and Spirit Maes"],
    [337, "Thurible, Crosier and Font"], [338, "Warding Items"], [339, "Random Loot"], [340, "Pestilence is Dead"]],
  Denizens: [
    [250, "Birdcatchers"], [252, "The Leech Market"], [254, "People of the Leech Market"], [256, "Orphans"],
    [258, "Villagers"], [262, "Encountering Denizens"], [265, "Creatures"], [266, "Bellringers"], [268, "Birds"],
    [270, "Boggin Bugges"], [272, "Droscas"], [274, "Eotricha"], [276, "Friars"], [278, "Gardeners"],
    [280, "Granny Redwork"], [282, "Hispids, Harvestmen and Hatchery Attendants"], [284, "Hellevore"],
    [286, "Laceworkers"], [288, "Lagomorpha"], [289, "Langr-balg"], [290, "Liceborn"], [292, "Misenmeists"],
    [296, "Modren"], [298, "Moths"], [299, "Mustelids"], [300, "Old Greysill"], [301, "Ordwites"],
    [302, "Scrivener"], [304, "Sleeping Sisters"], [306, "Sorg"], [307, "The Strigiforme"], [308, "Unquiet Dead"],
    [310, "The Mad Baker’s Lythe"], [312, "Remnants of Castle Lethe"], [314, "Husks of Pestilence"],
    [316, "Washerwomen"], [318, "Wasps"], [320, "Wyrekin"], [322, "Yrre and Yfel"], [324, "Zanvurm"]
  ]
};

export function splitJournalSections(chapter, sections) {
  const breaks = Object.hasOwn(chapterBreaks, chapter.title) ? chapterBreaks[chapter.title] : [];
  return sections.map(section => {
    const starts = [[section.start, section.name], ...breaks.filter(([page]) => page > section.start && page < section.end)];
    return {
      original: section,
      parts: starts.map(([start, name], index) => ({
        ...section, name, start, end: starts[index + 1]?.[0] ?? section.end
      }))
    };
  });
}
