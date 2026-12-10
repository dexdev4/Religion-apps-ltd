import type { Artifact } from './types';

// One artifact per month, earned by passing that month's review.
export const ARTIFACTS: Artifact[] = [
  {
    id: 'tablets',
    month: 1,
    name: 'Tablets of the Law',
    description:
      'Two tablets of stone "written with the finger of God" and given to Moses on Mount Sinai. Moses broke the first pair when he found Israel worshipping the golden calf, and God gave the covenant again on a second pair. They were later kept inside the Ark of the Covenant.',
    refs: ['EXO 31:18', 'EXO 32:19', 'EXO 34:1', 'DEU 10:1-5'],
    modeled: true,
  },
  {
    id: 'lampstand',
    month: 2,
    name: 'The Golden Lampstand',
    description: 'A lampstand of pure gold with seven lamps that burned in the tabernacle before the Lord.',
    refs: ['EXO 25:31-40', 'NUM 8:1-4'],
    modeled: false,
  },
  {
    id: 'shofar',
    month: 3,
    name: "Ram's-Horn Trumpet",
    description: "The trumpets of rams' horns the priests blew as Israel marched around Jericho.",
    refs: ['JOS 6:4-20'],
    modeled: false,
  },
  {
    id: 'alabaster',
    month: 4,
    name: 'Alabaster Jar',
    description: 'Mary of Bethany anointed Jesus with costly nard days before his death.',
    refs: ['JHN 12:1-8'],
    modeled: false,
  },
  {
    id: 'harp',
    month: 5,
    name: "David's Harp",
    description: 'The young David played the harp for King Saul, and the troubling spirit left him.',
    refs: ['1SA 16:23'],
    modeled: false,
  },
  {
    id: 'crown',
    month: 6,
    name: 'Royal Crown',
    description: 'The crown placed on the young King Joash, saved from Athaliah and crowned in the temple.',
    refs: ['2KI 11:12', '2CH 23:11'],
    modeled: false,
  },
  {
    id: 'scroll',
    month: 7,
    name: 'Scroll of the Law',
    description: 'Ezra read the book of the Law aloud from morning until midday as the people wept and rejoiced.',
    refs: ['NEH 8:1-12'],
    modeled: false,
  },
  {
    id: 'censer',
    month: 8,
    name: 'Incense Censer',
    description: '"Let my prayer be set before you like incense."',
    refs: ['PSA 141:2'],
    modeled: false,
  },
  {
    id: 'anchor',
    month: 9,
    name: 'Anchor of Hope',
    description: '"This hope we have as an anchor of the soul, a hope both sure and steadfast."',
    refs: ['HEB 6:19'],
    modeled: false,
  },
  {
    id: 'vessel',
    month: 10,
    name: "The Potter's Vessel",
    description: '"As the clay in the potter\'s hand, so are you in my hand."',
    refs: ['JER 18:1-6'],
    modeled: false,
  },
  {
    id: 'plumbline',
    month: 11,
    name: 'Plumb Line',
    description: 'Amos saw the Lord standing beside a wall with a plumb line in his hand.',
    refs: ['AMO 7:7-8'],
    modeled: false,
  },
  {
    id: 'magi',
    month: 12,
    name: 'Gifts of the Magi',
    description: 'Gold, frankincense and myrrh, brought to the child Jesus by wise men from the east.',
    refs: ['MAT 2:11'],
    modeled: false,
  },
];

export function artifactForMonth(month: number): Artifact {
  return ARTIFACTS[month - 1];
}
