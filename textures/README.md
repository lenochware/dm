# Bitmapové textury

## Prototyp ve Phaseru (větev `phaser`)

Phaser verze (`index.html`, `js/game.js`) načítá textury ze složky `textures/phaser-examples/`.
Jsou to **dočasné zástupné textury** z ukázek Phaseru (repozitář phaserjs/examples,
`public/assets/textures/retro-256` a `particles/flares`). Slouží jen k místnímu experimentování,
licence u nich uvedená není, a proto jsou v `.gitignore` a **nesmí se šířit ani commitovat**.
Před jakýmkoli zveřejněním je nahradíme vlastními nebo CC0 texturami.

Když složka chybí, hra použije procedurální textury (vyzkoušíte přes `index.html?proc`).
Přiřazení názvů k souborům je v `TEX_FILES` v `js/game.js`.

## Původní verze (manifest)

Hra kreslí všechny textury kódem. Libovolnou z nich lze nahradit obrázkem: soubor uložte
do této složky a zapište ho do `manifest.json`. Co v manifestu není (nebo se nenačte),
zůstane procedurální, takže textury můžete nahrazovat postupně.

```json
{
  "filter": "linear",
  "textures": {
    "wall": "stone_wall.png",
    "floor": "stone_floor.jpg",
    "ceiling": "ceiling.jpg"
  },
  "decor": {
    "lever_up": "lever_up.png"
  }
}
```

- **3D pohled** používá obrázek v plném rozlišení, **2D pohled** jeho zmenšeninu 64×64.
- `filter`: `"linear"` (vyhlazené, vhodné pro fotografické textury) nebo `"nearest"`
  (ostré pixely, vhodné pro pixel-art).
- Formát PNG, JPG nebo WebP. Doporučená velikost 256×256 nebo 512×512, čtvercová a **bezešvá**
  (jedna kopie textury pokrývá jednu stěnu nebo jedno políčko podlahy).
- Prohlížeč se při každém spuštění serveru zeptá, jestli se soubor změnil, takže po výměně
  obrázku stačí obnovit stránku.
- Co se načetlo a co ne, vypisuje konzole prohlížeče (F12).

## Názvy textur (`textures`)

| Název | Kde se použije |
|---|---|
| `wall` | běžná kamenná zeď |
| `wall_moss` | zeď s mechem |
| `wall_cave` | jeskynní stěna (2. patro) |
| `floor`, `floor_cave` | podlaha, jeskynní podlaha |
| `ceiling` | strop |
| `plate` | tlaková deska v podlaze |
| `pit`, `trapdoor` | otevřená jáma, zavřený poklop |
| `stairs_up`, `stairs_down` | schody (kreslí se na podlahu) |
| `teleport` | aktivní teleport (podlaha) |
| `door` | dřevěné dveře |
| `door_iron` | železná mříž – **potřebuje průhlednost** (PNG s alfa kanálem) |
| `door_rune` | runové dveře |
| `wood` | stůl a truhla (jen 3D pohled) |
| `altar_stone`, `altar_front` | oltář; `altar_front` je jeho přední strana (jen 3D pohled) |

## Názvy dekorací (`decor`)

Dekorace se kreslí přes texturu zdi, proto musí mít **průhledné pozadí** (PNG s alfa kanálem)
a celý obrázek odpovídá celé stěně.

`lever_up`, `lever_down`, `button`, `button_pressed`, `alcove`, `keyhole`, `keyhole_used`,
`plaque`, `fountain`, `sconce`, `sconce_empty`, `crack`, `altar`

## Licence

Používejte jen obrázky, které smíte šířit s hrou, ideálně **CC0** (volné dílo), např. z webů
ambientCG, Poly Haven nebo z OpenGameArt s filtrem licence CC0. U licencí CC-BY je potřeba
uvést autora (zapište ho sem do README). Nepoužívejte textury vytažené z jiných her ani
jejich „věrné překreslení“.

| Soubor | Zdroj | Autor | Licence |
|---|---|---|---|
| | | | |
