import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  haystack, matchesListing, parseQuery, placeFromParams, relevanceTier, nameKey,
  type Searchable,
} from './search-match'

function row(p: Searchable & { district: string }) {
  return { district: p.district, hay: haystack(p), names: nameKey(p.title, p.titleEn) }
}

const bangNa = row({
  title: 'ผาสุข พาเลซ', titleEn: 'Pasuk Palace',
  address: 'ผาสุข พาเลซ , 28 65 ซอยเพี้ยนพิณอนุสรณ์',
  district: 'บางนา', districtEn: 'Bang Na',
})
const lasalle = row({
  title: 'แอท ลาซาล อพาร์ทเม้นท์', titleEn: '@Lasalle Apartment',
  address: '3 ซอยลาซาล 20',
  district: 'บางนา', districtEn: 'Bang Na',
})
const bangKapi = row({
  title: 'Casa City รามคำแหง', titleEn: 'Home Office for Rent, Casa City Ramkhamhaeng',
  district: 'บางกะปิ', districtEn: 'Bang Kapi',
})
const bangYai = row({
  title: 'เพอร์เฟค พาร์ค', titleEn: 'House for Rent, Perfect Park Westgate',
  district: 'บางใหญ่', districtEn: 'Bang Yai',
})
const bangLamung = row({
  title: 'สโมสรพัทยา', titleEn: '',
  address: '165, 4, Bang Lamung',
  district: 'บางละมุง', districtEn: 'Bang Lamung',
})
const latPhrao = row({
  title: 'อีสท์วิลล์', titleEn: 'Eastville Residence',
  excerpt: 'ใกล้ central eastville',
  district: 'ลาดพร้าว', districtEn: 'Lat Phrao',
})
const dinDaeng = row({
  title: 'บ้านใน รัชดา', titleEn: 'Bannai Rachada Soi 5',
  address: '43 Ratchadaphisek Rd, Din Daeng, Bangkok 10400',
  excerpt: 'near MRT',
  district: 'ดินแดง', districtEn: 'Din Daeng',
})
const bangkokNoi = row({
  title: 'พี อพาร์ทเม้นท์', titleEn: 'P Apartment for rent studio unit at charansanitwong 37',
  excerpt: 'near MRT',
  district: 'บางกอกน้อย', districtEn: 'Bangkok Noi',
})
const sathon = row({
  title: 'ลุมพินี สวนพลู', titleEn: 'For rent LPN condo Suanplu Sathon',
  excerpt: 'Lumpini Place Suanplu - Sathorn near BTS',
  district: 'สาทร', districtEn: 'Sathon',
})
const dusit = row({
  title: 'เอสที อพาร์ทเม้นท์', titleEn: 'ST Apartment',
  district: 'ดุสิต', districtEn: 'Dusit',
})
const thongLo = row({
  title: 'Metro Luxe', titleEn: 'For Rent Metro Luxe Rama 4 near BTS Thong lor',
  excerpt: 'ใกล้ BTS ทองหล่อ',
  district: 'คลองเตย', districtEn: 'Khlong Toei',
})
const national = row({
  title: 'ออกัสตัน', titleEn: 'Aguston Sukhumvit 22',
  excerpt: 'Queen Sirikit National Convention Center',
  district: 'คลองเตย', districtEn: 'Khlong Toei',
})

const ALL = [bangNa, lasalle, bangKapi, bangYai, bangLamung, latPhrao, dinDaeng, bangkokNoi, sathon, dusit, thongLo, national]

function hits(q: string, listings = ALL) {
  const { terms } = parseQuery(q)
  return listings.filter(l => matchesListing(l.hay, terms, l.district))
}

test('Bang Na and Bangna match only the Bang Na district', () => {
  for (const q of ['Bang Na', 'bang na', 'BANGNA', 'Bangna', 'bangna']) {
    const found = hits(q)
    assert.deepEqual(found.map(l => l.district), ['บางนา', 'บางนา'], q)
  }
})

test('Lat Phrao, Ladprao and Latprao match only Lat Phrao', () => {
  for (const q of ['Lat Phrao', 'lat phrao', 'Ladprao', 'lad prao', 'Latprao']) {
    const found = hits(q)
    assert.equal(found.length, 1, q)
    assert.equal(found[0].district, 'ลาดพร้าว', q)
  }
})

test('short fragments do not match inside other words', () => {
  assert.equal(hits('Na').length, 0)
  assert.equal(hits('Bang').length, 1)
  assert.equal(hits('Bang')[0].district, 'บางละมุง')
  assert.ok(!hits('Bang').some(l => l.district === 'บางนา'))
  assert.ok(!hits('Na').some(l => l.district === 'บางนา'))
  assert.equal(hits('lat').length, 0)
})

test('Thai district and neighbourhood queries still match', () => {
  assert.equal(hits('บางนา').length, 2)
  assert.equal(hits('ลาดพร้าว').length, 1)
  assert.equal(hits('ทองหล่อ').length, 1)
  assert.equal(hits('ทองหล่อ')[0], thongLo)
  assert.equal(hits('สาทร').length, 1)
  assert.equal(hits('สาทร')[0].district, 'สาทร')
})

test('building names still match, including inside a Thai phrase', () => {
  assert.deepEqual(hits('eastville'), [latPhrao])
  assert.deepEqual(hits('ลาซาล'), [lasalle])
  assert.deepEqual(hits('ผาสุข'), [bangNa])
  assert.deepEqual(hits('pasuk'), [bangNa])
  assert.deepEqual(hits('perfect'), [bangYai])
})

test('Thong Lo is the place, not the letters thong and lo', () => {
  assert.deepEqual(hits('thong lo'), [thongLo])
  assert.deepEqual(hits('thonglor'), [thongLo])
  assert.deepEqual(hits('Thong Lo'), [thongLo])
})

test('Sathon and Sathorn are the Sathon district', () => {
  assert.deepEqual(hits('Sathon').map(l => l.district), ['สาทร'])
  assert.deepEqual(hits('Sathorn').map(l => l.district), ['สาทร'])
})

test('Bangkok Noi keeps the word Bangkok, which is otherwise ignored', () => {
  assert.deepEqual(parseQuery('Bangkok').terms, [])
  assert.deepEqual(hits('Bangkok Noi').map(l => l.district), ['บางกอกน้อย'])
})

test('a type word and a price are still parsed, and the area is what remains', () => {
  const typed = parseQuery('อพาร์ทเม้นท์')
  assert.deepEqual(typed.types, ['Apartment'])
  assert.deepEqual(typed.terms, [])

  const both = parseQuery('apartment bang na')
  assert.deepEqual(both.types, ['Apartment'])
  assert.deepEqual(hits('apartment bang na').map(l => l.district), ['บางนา', 'บางนา'])

  const priced = parseQuery('บางนา ไม่เกิน 15000')
  assert.equal(priced.priceMax, 15000)
  assert.deepEqual(hits('บางนา ไม่เกิน 15000').map(l => l.district), ['บางนา', 'บางนา'])

  const under = parseQuery('2 bed under 20k pet')
  assert.equal(under.beds, 2)
  assert.equal(under.priceMax, 20000)
  assert.deepEqual(under.terms, ['pet'])
})

test('a station link still resolves, and a pet amenity still matches', () => {
  const place = placeFromParams('E6', null)
  assert.equal(place?.kind, 'station')
  if (place?.kind === 'station') assert.equal(place.station.en, 'Thong Lo')

  const pet = row({
    title: 'ห้องเลี้ยงสัตว์', titleEn: 'Pet room',
    district: 'สาทร', districtEn: 'Sathon',
    amenities: ['เลี้ยงสัตว์ได้'],
  })
  assert.equal(hits('pet', [pet, sathon]).length, 1)
  assert.equal(hits('pet', [pet, sathon])[0], pet)
})

test('name ranking still prefers a building name over a stray word', () => {
  assert.equal(relevanceTier(latPhrao.names, 'eastville', parseQuery('eastville').terms), 0)
  assert.equal(relevanceTier(bangNa.names, 'ผาสุข', parseQuery('ผาสุข').terms) < 3, true)
  assert.equal(relevanceTier(dusit.names, 'st apartment', parseQuery('st apartment').terms) <= 1, true)
})
