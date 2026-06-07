import { db } from '../db/index.js';
import { translations } from '../db/schema.js';

const TRANSLATION_PAIRS: Array<[string, string]> = [
  ['gulerod', 'carrot'],
  ['kartoffel', 'potato'],
  ['tomat', 'tomato'],
  ['peberfrugt', 'bell pepper'],
  ['agurk', 'cucumber'],
  ['squash', 'zucchini'],
  ['loeg', 'onion'],
  ['porre', 'leek'],
  ['roedbede', 'beetroot'],
  ['kaal', 'cabbage'],
  ['groenkaal', 'kale'],
  ['spinat', 'spinach'],
  ['champignon', 'mushroom'],
  ['selleri', 'celery'],
  ['pastinak', 'parsnip'],
  ['majroe', 'turnip'],
  ['soedkartoffel', 'sweet potato'],
  ['broccoli', 'broccoli'],
  ['blomkaal', 'cauliflower'],
  ['salat', 'lettuce'],
  ['aeble', 'apple'],
  ['paere', 'pear'],
  ['appelsin', 'orange'],
  ['citron', 'lemon'],
  ['banan', 'banana'],
  ['vindrue', 'grape'],
  ['jordbaer', 'strawberry'],
  ['blaabaer', 'blueberry'],
  ['avocado', 'avocado'],
  ['persille', 'parsley'],
  ['dild', 'dill'],
  ['knoldselleri', 'celeriac'],
  ['knoldkaal', 'kohlrabi'],
  ['fennikel', 'fennel'],
  ['radise', 'radish'],
  ['foraarsloeg', 'spring onion'],
  ['hvidloeg', 'garlic'],
  ['ingefaer', 'ginger'],
  ['graeskar', 'squash'],
  ['aubergine', 'eggplant'],
  ['artiskok', 'artichoke'],
  ['asparges', 'asparagus'],
  ['majs', 'corn'],
  ['aert', 'pea'],
  ['groenboenner', 'green bean'],
  ['bladbede', 'chard'],
  ['rucola', 'rocket'],
  ['broendkarse', 'watercress'],
  ['pak choi', 'pak choi'],
  ['spidskaal', 'pointed cabbage'],
  ['roedkaal', 'red cabbage'],
  ['savojkaal', 'savoy cabbage'],
  ['romanesco', 'romanesco'],
  ['jordskokke', 'jerusalem artichoke'],
  ['koelrabi', 'rutabaga'],
  ['endivie', 'endive'],
  ['radicchio', 'radicchio'],
  ['cikorie', 'chicory'],
  ['rabarber', 'rhubarb'],
  ['blomme', 'plum'],
  ['mango', 'mango'],
  ['ananas', 'pineapple'],
  ['kiwi', 'kiwi'],
  ['melon', 'melon'],
  ['granataeble', 'pomegranate'],
  ['figen', 'fig'],
  ['dadel', 'date'],
  ['rosmarin', 'rosemary'],
  ['timian', 'thyme'],
  ['basilikum', 'basil'],
  ['mynte', 'mint'],
  ['koriander', 'coriander'],
  ['purloeg', 'chive'],
  ['estragon', 'tarragon'],
  ['salvie', 'sage'],
  ['oregano', 'oregano'],
  ['hvidkaal', 'white cabbage'],
  ['skalotteloeg', 'shallot'],
  ['peberrod', 'horseradish'],
  ['spansk peber', 'sweet pepper'],
  ['chili', 'chili pepper'],
  ['snogeboenner', 'sugar snap pea'],
  ['edamameboenner', 'edamame'],
  ['vaerloeg', 'spring onion'],
];

export function seedTranslations(): void {
  let seeded = 0;
  for (const [danish, english] of TRANSLATION_PAIRS) {
    const result = db
      .insert(translations)
      .values({
        danish: danish.toLowerCase(),
        english: english.toLowerCase(),
        source: 'seed',
        createdAt: new Date().toISOString(),
      })
      .onConflictDoNothing()
      .run();
    if (result.changes > 0) seeded++;
  }

  console.log(
    `Translation seed: ${seeded} new pairs added (${TRANSLATION_PAIRS.length} total in dataset)`
  );
}
