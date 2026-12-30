/**
 * Everyday Tulu words with their Kannada letters and meaning, for the characters' AI (server/chat/worker.js) and the voice
 * (tuluSpeech.ts). A selection from https://github.com/Jayantha1028/Tulu-translator, with simpler English-letter spelling.
 *
 * MIT License
 *
 * Copyright (c) 2026 Jay (Jayantha1028)
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
export const WORDS: ReadonlyArray<readonly [tulu: string, kannada: string, meaning: string]> = `
yaan ಯಾನ್ I
enna ಎನ್ನ my, mine
enk ಎಂಕ್ to me
ee ಈ you (to a child or close friend)
eer ಈರ್ you (polite)
eerena ಈರೆನ your (polite)
aaye ಆಯೆ he
aal ಆಲ್ she
akulu ಅಕುಲು they
nama ನಮ we, you and I together
enkulu ಎಂಕುಲು we, but not you
dada ದಾದ what
daayeg ದಾಯೆಗ್ why
encha ಎಂಚ how
olpa ಒಲ್ಪ where
olu ಒಲು where
odeg ಓಡೆಗ್ where to
epa ಏಪ when
eth ಏತ್ how much, how many
mulpa ಮುಲ್ಪ here
alpa ಅಲ್ಪ there
itte ಇತ್ತೆ now
ini ಇನಿ today
elle ಎಲ್ಲೆ tomorrow
kode ಕೋಡೆ yesterday
kaande ಕಾಂಡೆ morning
bayya ಬಯ್ಯ evening
raatre ರಾತ್ರೆ night
sari ಸರಿ right, correct
aavu ಆವು okay, alright
bodu ಬೋಡು want, need
bodchi ಬೊಡ್ಚಿ do not want, no need
teriyundu ತೆರಿಯುಂಡು understood, known
teriyiji ತೆರಿಯಿಜಿ do not know
gottuji ಗೊತ್ತುಜಿ do not know
tikkundu ತಿಕ್ಕುಂಡು is available, can be found
tikkiji ತಿಕ್ಕಿಜಿ is not available
pudar ಪುದರ್ name
ooru ಊರು village, home town
illa ಇಲ್ಲ house, home
illag ಇಲ್ಲಗ್ to the house, homewards
illad ಇಲ್ಲಡ್ in the house, at home
bele ಬೇಲೆ work, job
baase ಬಾಸೆ language
daari ದಾರಿ road, way
kudla ಕುಡ್ಲ Mangaluru
kudlag ಕುಡ್ಲಗ್ to Mangaluru
appe ಅಪ್ಪೆ mother
ammer ಅಮ್ಮೆರ್ father
anne ಅಣ್ಣೆ elder brother
megye ಮೆಗ್ಯೆ younger brother
akka ಅಕ್ಕ elder sister
megdi ಮೆಗ್ದಿ younger sister
baale ಬಾಲೆ child, baby
kandani ಕಂಡನಿ husband
bodedi ಬೊಡೆದಿ wife
ajje ಅಜ್ಜೆ grandfather
ajji ಅಜ್ಜಿ grandmother
dosti ದೋಸ್ತಿ friend
ponnu ಪೊಣ್ಣು girl
nuppu ನುಪ್ಪು cooked rice
per ಪೇರ್ milk
neer ನೀರ್ water
chaa ಚಾ tea
kaapi ಕಾಪಿ coffee
meen ಮೀನ್ fish
kori ಕೋರಿ chicken
taaraayi ತಾರಾಯಿ coconut
bajjeyi ಬಜ್ಜೆಯಿ arecanut
barsa ಬರ್ಸ rain
portu ಪೊರ್ತು sun, time
sude ಸುದೆ river
kadal ಕಡಲ್ sea, ocean, beach
too ತೂ fire
puchche ಪುಚ್ಚೆ cat
naayi ನಾಯಿ dog
petta ಪೆತ್ತ cow
pili ಪಿಲಿ tiger
baakil ಬಾಕಿಲ್ door
kaas ಕಾಸ್ money, coins
duddu ದುಡ್ಡು money
tare ತರೆ head
kaar ಕಾರ್ leg, foot
edde ಎಡ್ಡೆ good
porlu ಪೊರ್ಲು beautiful
malla ಮಲ್ಲ big
elya ಎಲ್ಯ small
mast ಮಸ್ತ್ very, many, a lot
baari ಬಾರೀ very
maata ಮಾತ all, everything
onji ಒಂಜಿ one
radd ರಡ್ಡ್ two
mooji ಮೂಜಿ three
naal ನಾಲ್ four
ain ಐನ್ five
aaji ಆಜಿ six
el ಏಳ್ seven
enma ಎನ್ಮ eight
orumba ಒರುಂಬ nine
patt ಪತ್ತ್ ten
irva ಇರ್ವ twenty
noodu ನೂದು hundred
bale ಬಲೆ come (polite)
pole ಪೋಲೆ go (polite)
tinle ತಿನ್ಲೆ eat (polite request)
parle ಪರ್ಲೆ drink (polite request)
toole ತೂಲೆ see, look (polite request)
kenle ಕೇನ್ಲೆ ask, listen (polite request)
paaterle ಪಾತೆರ್ಲೆ speak (polite request)
kullule ಕುಳ್ಳುಲೆ sit (polite request)
untule ಉಂತುಲೆ stop, wait (polite request)
korle ಕೊರ್ಲೆ give (polite request)
detonle ದೆತೊನ್ಲೆ take (polite request)
malpule ಮಲ್ಪುಲೆ do (polite request)
panle ಪನ್ಲೆ tell, say (polite request)
konale ಕೊನಲೆ bring (polite request)
barpe ಬರ್ಪೆ I come, I will come
barpar ಬರ್ಪರ್ you come
barper ಬರ್ಪೆರ್ they come
barpundu ಬರ್ಪುಂಡು it comes
batte ಬತ್ತೆ I came
batter ಬತ್ತೆರ್ they came
battund ಬತ್ತ್ಂಡ್ it came
barpuji ಬರ್ಪುಜಿ it does not come
pope ಪೋಪೆ I go, I will go
popar ಪೋಪರ್ you go
poper ಪೋಪೆರ್ they go
popa ಪೋಪ we go, let us go
poye ಪೋಯೆ I went
poyer ಪೋಯೆರ್ they went
tinpe ತಿನ್ಪೆ I eat
tinde ತಿಂದೆ I ate
parpe ಪರ್ಪೆ I drink
toope ತೂಪೆ I see, I look
tooye ತೂಯೆ I saw
kenpe ಕೇನ್ಪೆ I ask, I listen
kende ಕೇಂಡೆ I heard, I asked
paaterpe ಪಾತೆರ್ಪೆ I speak
korpe ಕೊರ್ಪೆ I give
koriye ಕೊರಿಯೆ I gave
malpuve ಮಲ್ಪುವೆ I do, I make
malte ಮಲ್ತೆ I did, I made
panpe ಪನ್ಪೆ I say
pande ಪಂಡೆ I said
ulle ಉಲ್ಲೆ I am (somewhere)
ullar ಉಲ್ಲರ್ you are (somewhere)
uller ಉಲ್ಲೆರ್ they are (somewhere)
undu ಉಂಡು there is
ijji ಇಜ್ಜಿ there is not, no
aapundu ಆಪುಂಡು it happens, it is possible
aayiji ಆಯಿಜಿ it did not happen
`.trim().split('\n').map((line) => {
  const [tulu, kannada, ...meaning] = line.split(' ');
  return [tulu, kannada, meaning.join(' ')] as const;
});
