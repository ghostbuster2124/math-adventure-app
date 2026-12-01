# Reken Avontuur · Math Adventure 🦉

A math game for 5–6 year olds, in **Dutch and English** (Flemish school style). It works **offline** on an Android tablet after it has been opened once.

Every instruction is **read aloud** (in Dutch, English, or both), so the child doesn't need to be able to read. The buttons are big, mistakes are never punished (the child just tries again), and every round of 8 questions earns stars and a sticker.

## Dutch and English

- **Flag button (top right)** switches the text on screen: 🇧🇪 🇬🇧 both languages (Dutch with English underneath) → 🇧🇪 Dutch only → 🇬🇧 English only.
- **⚙️ Ouders / Parents → Read aloud** chooses the voice: Off, Dutch, Dutch + English, or English. Default: Dutch, so the child hears the words used at school.
- **⚙️ Ouders / Parents → Word list**: the Dutch math words your child hears at school (verliefde harten, tiental, eenheid, gedeeld door…) with English meanings. Tap a word to hear how it's pronounced in Dutch.
- On the abacus, English mode shows H / T / **O** (hundreds, tens, ones); Dutch shows H / T / **E** (honderdtal, tiental, eenheid).

## Learning first: 📖 Leren and 💡 help

- **📖 Leren / Learn**: every game starts with a short picture lesson (5–9 slides) that explains the idea for a child who has never done maths: what counting is, what *plus* and *min* mean, what "more" and "fewer" are, why 10 cubes make one rod, how the crocodile 🐊 eats the bigger number… Every slide is read aloud and many slides animate (counting along, a frog hopping on the number line, cookies being shared). A 📖 badge on a game tile means its lesson hasn't been done yet.
- **💡 Help**: a help button on each question shows *how* to solve it instead of just giving the answer: it counts the pictures one by one with numbered badges, lets the frog hop on a number line, lines two groups up side by side, or shows the ten frame. After a first mistake the help starts by itself.
- **Tap to count**: tapping a picture gives it the next number and says it aloud, so the child learns to count each thing once.

Suggested order for a beginner: Tellen → Meer of minder → Plus → Min → Rekenrek → Hoofdrekenen → Keer → Delen → Getallen → Telraam.

## The 10 games (each with 3 levels: 🐣 Makkelijk · 🐥 Gewoon · 🦁 Moeilijk)

| Game | What it teaches |
|---|---|
| 🐞 **Tellen** | Counting objects to 5 / 10 / 20 (grouped in fives), dice patterns, "tap 4 ducks", recognising spoken numbers, zero |
| ⚖️ **Meer of minder** *(new)* | Which group has more / fewer / the same, bigger and smaller numbers, before and after, the signs < = > (the crocodile), the biggest of three numbers up to 200 |
| 💯 **Getallen** | Numbers to 20 / 100 / 200: hearing a number, MAB blocks (H-T-E), how many tens / ones, the missing number, counting on in jumps (1, 2, 5, 10) |
| ➕ **Plus** | Little stories ("3 frogs, 2 more jump in"), dice, the frog on the number line, ten frames up to 20, the missing number (7 + ? = 12) |
| ➖ **Min** | Little stories ("5 balloons, 2 go pop"), crossing out, jumping back on the number line, ten frames up to 20 |
| ✖️ **Keer** | Equal groups in baskets / boxes / bowls ("3 mandjes met 2 appels"), repeated adding (2 + 2 + 2), tables of 2, 5 and 10 |
| ➗ **Delen** | Sharing fairly: the child taps the animals to share out the food, then answers "how many does each one get?" Help shows "one for each animal, in turns" |
| 🔴 **Rekenrek** | The 20-bead rekenrek used in Flemish classrooms (5 red + 5 white per row): make a number, read a number, add up to 20. Also has a free-play mode |
| 🧮 **Telraam** | Abacus with H / T / E rods. 10 beads swap automatically into 1 bead on the next rod ("10 eenheden worden 1 tiental!"). Also has a free-play mode |
| 🧠 **Hoofdrekenen** | Mental math: *verliefde harten* (pairs that make 10), +1 / −1, doubles, halves, the *splitshuis* (number house), sums to 20 via "make 10 first", tens up to 200 |

It uses the Flemish conventions: `:` for division, and the colour code **H = green, T = red, E = blue**.

## Putting it on GitHub Pages

1. Upload all of these files to the repo (keep the `icons` folder):
   `index.html`, `app.js`, `style.css`, `sw.js`, `manifest.webmanifest`, `icons/`
2. On GitHub: **Settings → Pages → Source: Deploy from a branch → `main` / `(root)` → Save**.
3. After about a minute the app is live at
   `https://ghostbuster2124.github.io/math-adventure-app/`

## Installing on the Android tablet (for offline use)

1. Open the link above in **Chrome** on the tablet while you're on Wi-Fi.
2. Tap **⋮ → Add to home screen / Install app**.
3. Open the app once from the home screen icon. From then on it works **without internet**, full-screen.

### Making the voice work offline
The voice comes from the tablet's own text-to-speech, which needs a Dutch voice installed on the tablet:
**Settings → System → Languages → Text-to-speech output → Google → ⚙️ → Install voice data → Nederlands (België)** (and English, if you use the English voice).
You can test the voice in the app under **⚙️ Ouders → ▶️ Test stem**.

## Updating the app later
If you change any file, also bump the version in `sw.js` (for example `reken-avontuur-v3` → `v4`). The tablet picks up the new version the next time it opens the app while online.

Progress (stars and stickers) is saved on the tablet itself. You can reset it under **⚙️ Ouders**.
