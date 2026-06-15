# Continuation Prompt: Generate Produce Knowledge Base

Use this prompt with Claude to generate an extended knowledge base for the mcp-veggie system. The output should be a JSON file that the MCP server can load alongside the freshness data to provide Hermes with the rich context needed for practical, Denmark-specific food advice.

---

## The Prompt

```
You are building a produce knowledge base for a household AI assistant (Hermes) that manages weekly organic veggie box deliveries from Aarstiderne in Denmark. The household is a family of 3: two adults and a 7-year-old who is texture-sensitive.

The AI needs to give advice at the quality level of an experienced Danish home cook who also understands food science — not generic "store in fridge" tips, but practical guidance like:

- "You have ~0.6kg pears and 0.8kg apples left — that's maybe 0.5-0.8L of juice, which is a lot of effort for a 5L jar that'll be mostly empty"
- "Cheap eating apples from Bilka/Rema work fine alongside your Topaz/Natyre"
- "Hokkaido pumpkin skin is edible after roasting — no need to peel, which saves 10 minutes"
- "Ramsløg freezes well as pesto — blend with rapeseed oil and freeze in ice cube trays for year-round use"

For EACH of the following produce items, generate a JSON object with these fields:

```json
{
  "name": "english name (matches freshness-data.json)",
  "category": "root_vegetable|leafy_green|brassica|allium|fruit|berry|citrus|tropical|herb|mushroom|legume|wild_plant|squash",
  "danish_season": {
    "start_month": 1-12 or null if imported year-round,
    "end_month": 1-12 or null,
    "peak_months": [list of months],
    "source": "danish_farm|import|both"
  },
  "yield_notes": "Practical yield info — e.g., '1kg apples → ~600ml juice', '1 head cauliflower → ~500g florets', '1 bunch kale → ~200g stripped leaves'",
  "preservation_methods": [
    {
      "method": "ferment|pickle|jam|dry|freeze|sauce|soup_base|stock|infuse|syrup|juice|dehydrate|salt|smoke|compote|chutney",
      "description": "Specific how-to in 1-2 sentences, mentioning equipment needed",
      "effort": "trivial|easy|moderate|involved",
      "shelf_life_days": number,
      "kid_friendly": true/false
    }
  ],
  "waste_rescue": "What to do when this item is past its prime but not spoiled — specific actionable advice",
  "flavor_profile": {
    "primary": ["sweet", "bitter", "earthy", "peppery", "sour", "umami", "mild", "sharp", "floral", "nutty"],
    "pairs_well_with": ["list of other produce items by english name"],
    "avoid_combining_with": ["items that clash"] or []
  },
  "kid_strategy": {
    "acceptance_level": "easy|moderate|hard|very_hard",
    "texture_notes": "What a texture-sensitive 7yo might object to",
    "winning_preparations": ["Specific preparations that work for picky kids — e.g., 'grated into pasta sauce', 'as chips/crisps', 'in smoothie with banana'"],
    "hiding_methods": ["Ways to include without the kid noticing — e.g., 'pureed into tomato sauce', 'blended into pancake batter'"]
  },
  "danish_context": "Denmark-specific info: where to buy more (Bilka, Rema, Netto, Torvehallerne), Danish recipe traditions, common Danish preparations, local terminology",
  "ethylene": {
    "produces": "high|moderate|low|none",
    "sensitive": true/false,
    "note": "Practical storage implication — e.g., 'keep away from bananas'"
  },
  "typical_box_quantity": "What Aarstiderne typically sends — e.g., '500g', '1 bunch', '3-4 pieces', '1 head'",
  "days_to_use_first_in_box": "Relative priority 1-3: 1=use within 2-3 days, 2=use within a week, 3=keeps well, use last"
}
```

Generate entries for ALL of these items (grouped for your reference, but output as a flat JSON array):

**Root Vegetables:** carrot, potato, parsnip, turnip, sweet potato, beetroot, celeriac, jerusalem artichoke, rutabaga, parsley root, salsify, new potato, black radish, radish, kohlrabi

**Brassicas:** cabbage, kale, red kale, broccoli, cauliflower, pointed cabbage, red cabbage, savoy cabbage, romanesco, brussels sprout, cavolo nero, collard greens, napa cabbage, tenderstem broccoli, white cabbage, pak choi

**Alliums:** onion, red onion, leek, spring onion, garlic, shallot, banana shallot, green garlic

**Leafy Greens & Salad:** lettuce, spinach, baby spinach, chard, rocket, watercress, endive, radicchio, chicory, romaine lettuce, little gem lettuce, lamb's lettuce, pea shoots, mizuna, puntarelle, broccoli rabe, purslane

**Squash & Gourd:** zucchini, butternut squash, hokkaido pumpkin, eggplant

**Fruit — Pome & Stone:** apple, pear, peach, nectarine, apricot, cherry, plum, flat peach, mirabelle plum, quince

**Fruit — Citrus:** orange, lemon, lime, grapefruit, blood orange, clementine, bergamot

**Fruit — Tropical & Exotic:** banana, mango, pineapple, kiwi, avocado, passion fruit, dragon fruit, persimmon, fig, date, melon, watermelon, honeydew melon, cantaloupe, pomegranate, grape, rhubarb

**Berries:** strawberry, blueberry, raspberry, blackberry, blackcurrant, redcurrant, gooseberry, elderberry, sea buckthorn, rosehip, lingonberry

**Mushrooms:** mushroom, chanterelle, porcini, oyster mushroom, portobello, shiitake, morel

**Herbs:** parsley, dill, mint, rosemary, thyme, basil, coriander, chive, tarragon, sage, oregano, chervil, lovage, cress, lemon balm, lemongrass, fresh turmeric, ginger

**Wild Plants:** wild garlic, wood sorrel, stinging nettle

**Legumes:** pea, green bean, sugar snap pea, runner bean, fava bean, snow pea, okra, edamame, corn, baby corn, white asparagus, asparagus, artichoke

**IMPORTANT GUIDELINES:**

1. **Be specific, not generic.** "Grate into bolognese sauce" beats "add to recipes." Real quantities, real times, real temperatures.

2. **Danish context matters.** Reference Danish stores (Bilka, Rema 1000, Netto, Føtex, Torvehallerne, grønttorvet), Danish recipes (frikadeller, stegt flæsk, smørrebrød, rødgrød, æblekage, grønkålssalat), and seasonal traditions (julefrokost, påskefrokost, sankthans, høstfest).

3. **Preservation methods should be practical for a busy household** — not artisan projects. Quick pickle (30 min), freezer pesto (15 min), and "roast and freeze" are better than multi-day fermentation projects unless the item really calls for it.

4. **Kid strategies must be real.** A 7-year-old who is texture-sensitive won't eat "a nice salad." They might eat carrot sticks with hummus, zucchini hidden in muffins, or sweet potato fries. Be honest about acceptance_level.

5. **Yield notes should enable quick mental math.** "This box has 500g carrots and 300g parsnips — is that enough for a soup for 3?" The AI needs to answer that.

6. **Waste rescue is the core value proposition.** Every item needs a concrete "it's getting soft/wilted/spotty, here's what to do RIGHT NOW" answer. Smoothie, stock, pesto, quick pickle, or compost — be decisive.

7. **Ethylene data must be accurate** — this drives storage co-location advice. Apples and bananas produce high ethylene; leafy greens are sensitive. Getting this wrong means faster spoilage.

Output the result as a single JSON array. No markdown wrapping, no commentary — just the JSON.
```

---

## How to Use the Output

1. Save the generated JSON as `src/seed/produce-knowledge.json`
2. Create a new DB table (`produce_knowledge`) and seed script to load it
3. Update the LLM prompts in `src/services/llm.ts` to include relevant knowledge when generating recipes, meal plans, and clearout summaries
4. The `check_alerts` tool should use `waste_rescue` data when items are near expiry
5. The `generate_recipes` tool should use `kid_strategy` and `flavor_profile.pairs_well_with`
6. The `get_eating_order` tool should use `days_to_use_first_in_box` as a tiebreaker

## Expected Output Size

~150 items × ~500 bytes average = ~75KB JSON file. This is small enough to load entirely into memory for prompt construction.

## Iteration

After generating, audit the output by checking:
- Do all `name` fields match entries in `freshness-data.json`?
- Are `preservation_methods` realistic for a household (not restaurant-scale)?
- Are `kid_strategy.winning_preparations` things a real 7-year-old would eat?
- Does `danish_context` reference real stores and real Danish dishes?
- Are `yield_notes` quantified (grams, ml, portions)?

Regenerate any entries that are too generic. The bar is: would an experienced Danish home cook find this useful, or would they roll their eyes?
