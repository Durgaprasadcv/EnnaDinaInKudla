// Run with `npm run check:talk`. Every phrase has Kannada letters, and every opening line has something to answer.
import { GOODBYE, GREETINGS, repliesTo, scriptWord, type Line, type Reply } from '../src/world/talk';
import { buildPeople } from '../src/world/people';
import * as THREE from 'three';
import fs from 'node:fs';

const listed = new Set([...fs.readFileSync('server/chat/seed.sql', 'utf8').matchAll(/^ {2}\('((?:[^']|'')+)', '/gm)].map((m) => m[1].replace(/[\s.!?]+$/, '')));

const said: Array<[Line, Reply[]]> = GREETINGS.map((line) => [line, repliesTo(line)]);
const people = buildPeople(new THREE.Group(), []);
let first = '';
people.talk = (_, line, replies) => { first = line[0]; said.push([line, replies]); };
for (const person of people.interactables) {
  person.interact();
  const opening = first;
  let turns = 1;
  for (person.interact(); first !== opening; person.interact()) turns++;
  if (turns > 6) throw new Error(`${person.id}: lines never come round again`);
}
for (const [line, replies] of said) {
  if (replies.length < 3) throw new Error(`${line[0]}: only ${replies.length} replies`);
  if (new Set(replies.map((r) => r.you[0])).size !== replies.length) throw new Error(`${line[0]}: the same reply twice`);
  for (const [tulu, english] of [line, ...[...replies, GOODBYE].flatMap((r) => [r.you, r.them])]) {
    if (!listed.has(tulu.replace(/[\s.!?]+$/, ''))) throw new Error(`Not in server/chat/seed.sql, so the owner cannot correct it: ${tulu}`);
    for (const word of tulu.match(/[a-z]+/gi) ?? []) if (!scriptWord(word)) throw new Error(`No Kannada letters for: ${word}`);
    if (!/[.!?]$/.test(english)) throw new Error(`Unfinished English: ${english}`);
  }
}
if (scriptWord('weather')) throw new Error('English is not Tulu');
console.log(`talk check ok, ${said.length} openings`);
