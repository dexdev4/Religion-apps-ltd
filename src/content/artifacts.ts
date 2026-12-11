import type { Artifact } from './types';

// One artifact per month, earned by passing that month's review.
export const ARTIFACTS: Artifact[] = [
  {
    id: 'tablets',
    month: 1,
    name: 'Tablets of the Law',
    description:
      'Two tablets of stone "written with God\'s finger" and given to Moses on Mount Sinai. Moses broke the first pair when he found Israel worshipping the golden calf, and God gave the covenant again on a second pair. They were later kept inside the Ark of the Covenant.',
    refs: ['EXO 31:18', 'EXO 32:19', 'EXO 34:1', 'DEU 10:1-5'],
    modeled: true,
  },
  {
    id: 'lampstand',
    month: 2,
    name: 'The Golden Lampstand',
    description:
      'Hammered from a single talent of pure gold, with three branches on each side of a central shaft and cups "like almond blossoms". Its seven lamps stood in the Holy Place across from the table of bread, kept burning with pure olive oil "from evening to morning". In Revelation, John sees Christ walking among seven golden lampstands.',
    refs: ['EXO 25:31-40', 'LEV 24:1-4', 'NUM 8:1-4', 'REV 1:12-13'],
    modeled: true,
  },
  {
    id: 'shofar',
    month: 3,
    name: "Ram's-Horn Trumpet",
    description:
      "Seven priests carried \"trumpets of rams' horns\" before the ark as Israel marched around Jericho, once a day for six days and seven times on the seventh. At the long blast the people shouted, and the wall fell down flat. The same horn, the shofar, sounded at Sinai, announced the Year of Jubilee, and was blown by Gideon's three hundred. It is still sounded at the Jewish New Year.",
    refs: ['JOS 6:4-20', 'EXO 19:16-19', 'LEV 25:9', 'JDG 7:16-22'],
    modeled: true,
  },
  {
    id: 'alabaster',
    month: 4,
    name: 'Alabaster Jar',
    description:
      'At a supper in Bethany, in the last days before Jesus\' death, a woman came with "an alabaster jar of ointment of pure nard—very costly. She broke the jar and poured it over his head." John names her Mary, the sister of Martha and Lazarus, and says "the house was filled with the fragrance of the ointment." Some called it a waste of a year\'s wages. Jesus said she had kept it for the day of his burial, and that what she had done would be told wherever the good news is preached.',
    refs: ['MRK 14:3-9', 'JHN 12:1-8'],
    modeled: true,
  },
  {
    id: 'harp',
    month: 5,
    name: "David's Harp",
    description:
      'When a troubling spirit came on King Saul, his servants looked for "a man who is a skillful player on the harp," and found a shepherd boy from Bethlehem, "a son of Jesse." "When the spirit from God was on Saul, David took the harp and played with his hand; so Saul was refreshed and was well." David\'s harp was a kinnor, a wooden lyre with strings of gut. He became "the sweet psalmist of Israel," and the Psalms still call people to praise God "with the harp of ten strings."',
    refs: ['1SA 16:14-23', '2SA 23:1', 'PSA 33:2'],
    modeled: true,
  },
  {
    id: 'crown',
    month: 6,
    name: 'Royal Crown',
    description:
      'When Queen Athaliah "destroyed all the royal offspring," one baby was saved. Joash was hidden "in the LORD\'s house six years," and David\'s line, which God had promised would last, came down to one small boy. In the seventh year the priest Jehoiada "brought out the king\'s son, and put the crown on him, and gave him the covenant." The people "clapped their hands, and said, \'Long live the king!\'" God\'s promise had looked fragile, but it did not fail.',
    refs: ['2KI 11:1-12', '2CH 23:11', '2SA 7:16'],
    modeled: true,
  },
  {
    id: 'scroll',
    month: 7,
    name: 'Scroll of the Law',
    description:
      'Back from exile, with the walls of Jerusalem newly rebuilt, "all the people gathered themselves together as one man" and asked Ezra to bring out the book of the law. He stood "on a pulpit of wood, which they had made for the purpose," and when he opened the scroll, "all the people stood up." He read "from early morning until midday," and the Levites "gave the sense, so that they understood the reading." The people wept as they heard it, and were told, "Don\'t be grieved, for the joy of the LORD is your strength."',
    refs: ['NEH 8:1-12', 'EZR 7:10', 'PSA 19:7-11'],
    modeled: true,
  },
  {
    id: 'censer',
    month: 8,
    name: 'Incense Censer',
    description:
      'Every morning and evening a priest burned "incense of sweet spices" on the golden altar before the veil, "a perpetual incense before the LORD throughout your generations." The psalmist asked that his own prayer rise the same way: "Let my prayer be set before you like incense; the lifting up of my hands like the evening sacrifice." When a plague broke out in the desert, Aaron took his censer and "ran into the middle of the assembly... He stood between the dead and the living; and the plague was stayed." And in John\'s vision of heaven an angel stands at the altar "having a golden censer," and "the smoke of the incense, with the prayers of the saints, went up before God."',
    refs: ['PSA 141:2', 'EXO 30:7-8', 'NUM 16:46-48', 'REV 8:3-4'],
    modeled: true,
  },
  {
    id: 'anchor',
    month: 9,
    name: 'Anchor of Hope',
    description:
      'On Paul\'s voyage to Rome, with a storm driving the ship toward the rocks, the sailors "let go four anchors from the stern, and wished for daylight." Hebrews gives believers an anchor of their own, held by two unchangeable things "in which it is impossible for God to lie": "This hope we have as an anchor of the soul, a hope both sure and steadfast and entering into that which is within the veil, where as a forerunner Jesus entered for us." The first Christians carved anchors on tombs in the catacombs of Rome, a sign of hope whose crossbar quietly made the shape of a cross. The plaque on this one reads ΕΛΠΙΣ, the Greek word for hope.',
    refs: ['HEB 6:17-20', 'ACT 27:27-32'],
    modeled: true,
  },
  {
    id: 'vessel',
    month: 10,
    name: "The Potter's Vessel",
    description:
      'Jeremiah was sent down to the potter\'s house, and there the potter was "making something on the wheels." "When the vessel that he made of the clay was marred in the hand of the potter, he made it again another vessel, as seemed good to the potter to make it." Then the word of the LORD came: "Behold, as the clay in the potter\'s hand, so are you in my hand." Isaiah turns the picture into a prayer: "We are the clay and you our potter. We all are the work of your hand." Paul adds that God keeps his treasure "in clay vessels, that the exceeding greatness of the power may be of God and not from ourselves." Here a jug still wet from the wheel stands beside the pot that was marred, and a fired storage jar shows what clay becomes in patient hands.',
    refs: ['JER 18:1-6', 'ISA 64:8', '2CO 4:7'],
    modeled: true,
  },
  {
    id: 'plumbline',
    month: 11,
    name: 'Plumb Line',
    description:
      'Amos was shown a vision: "behold, the Lord stood beside a wall made by a plumb line, with a plumb line in his hand." "Amos, what do you see?" "A plumb line." "Behold, I will set a plumb line in the middle of my people Israel." A weight on a cord does not flatter: it shows whether a wall is true. Isaiah hears God say, "I will make justice the measuring line, and righteousness the plumb line," beside "a precious cornerstone of a sure foundation." And when the exiles rebuilt the temple, Zechariah saw the same tool as a sign of hope: "who despises the day of small things? For these seven shall rejoice, and shall see the plumb line in the hand of Zerubbabel." Here a corner of dressed stone is raised true to the line, and a bronze bob hangs beside it.',
    refs: ['AMO 7:7-8', 'ISA 28:16-17', 'ZEC 4:10'],
    modeled: true,
  },
  {
    id: 'magi',
    month: 12,
    name: 'Gifts of the Magi',
    description:
      'Wise men from the east followed a star to Bethlehem. "When they saw the star, they rejoiced with exceedingly great joy. They came into the house and saw the young child with Mary, his mother, and they fell down and worshiped him. Opening their treasures, they offered to him gifts: gold, frankincense, and myrrh." Isaiah had foreseen it: "Nations will come to your light, and kings to the brightness of your rising... They will bring gold and frankincense, and will proclaim the praises of the LORD." Christians have long read the three gifts as a confession: gold for a king, frankincense for God, and myrrh, the spice of burial, for one who would die. Here they rest on blue velvet: a gilded casket of coins with a star sewn into its lid, a tall silver jar of myrrh, and a footed bowl heaped with tears of frankincense.',
    refs: ['MAT 2:10-11', 'ISA 60:3', 'ISA 60:6'],
    modeled: true,
  },
];

export function artifactForMonth(month: number): Artifact {
  return ARTIFACTS[month - 1];
}

/** The name for use mid-sentence: "the Tablets of the Law", "the Golden Lampstand". */
export function withThe(a: Artifact): string {
  return a.name.startsWith('The ') ? `the ${a.name.slice(4)}` : `the ${a.name}`;
}
