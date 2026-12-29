import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveCityLocation } from '../src/catalog/cityLocation.js';
import { resolveRussianRegionLocation, resolveRussianStationNameCity } from '../src/catalog/russianRegions.js';
import { buildPointsResponse, type CatalogStation } from '../src/catalog/service.js';

test('city lookup is country-scoped, bilingual and rejects regions and ambiguity', () => {
  for (const state of ['Москва', 'Moscow', 'г. Москва', 'Moscow (Russia)', 'The Russian Federation,Moscow']) {
    assert.equal(resolveCityLocation({ countrycode: 'RU', state })?.geonameId, 524901);
  }
  assert.equal(resolveCityLocation({ country: 'The Russian Federation', state: 'Saint-Petersburg' })?.geonameId, 498817);
  assert.equal(resolveCityLocation({ countrycode: 'RU', state: 'Chelyabinsk' })?.geonameId, 1508291);
  assert.equal(resolveCityLocation({ countrycode: 'RU', state: 'Kaliningrad' })?.geonameId, 554234);
  assert.equal(resolveCityLocation({ countrycode: 'RU', state: 'Калининград' })?.geonameId, 554234);
  for (const state of ['', 'Московская область', 'Perm region', 'Russia', 'Web', 'Киров', 'Radio Moscow', 'Moscow (Idaho)', 'Moscow, US', 'Volga']) {
    assert.equal(resolveCityLocation({ countrycode: 'RU', state }), null, state);
  }
  assert.equal(resolveCityLocation({ countrycode: 'US', state: 'Moscow' }), null);
});

test('Russian federal subjects resolve to regional capitals without broad macro-regions', () => {
  assert.equal(resolveRussianRegionLocation({ country: 'The Russian Federation', state: "Sverdlovskaja oblast'" })?.name, 'Sverdlovsk Oblast');
  assert.equal(resolveRussianRegionLocation({ country: 'The Russian Federation', state: "Novosibirskaja oblast'" })?.name, 'Novosibirsk Oblast');
  assert.equal(resolveRussianRegionLocation({ country: 'The Russian Federation', state: 'Habarovskij kraj' })?.name, 'Khabarovsk Krai');
  assert.equal(resolveRussianRegionLocation({ country: 'The Russian Federation', state: 'Tatarstan, Respublika' })?.name, 'Tatarstan');
  assert.equal(resolveRussianRegionLocation({ country: 'The Russian Federation', state: 'Kamchatskiy kray' })?.name, 'Kamchatka Krai');
  assert.equal(resolveRussianRegionLocation({ countrycode: 'RU', state: 'Кемеровская область' })?.name, 'Kemerovo Oblast');
  for (const rejected of ['', 'Russia', 'The Russian Federation', 'Siberia', 'Ural', 'Volga', 'Web', 'Pangea']) {
    assert.equal(resolveRussianRegionLocation({ countrycode: 'RU', state: rejected }), null, rejected);
  }
  assert.equal(resolveRussianRegionLocation({ countrycode: 'US', state: 'Tatarstan' }), null);
});

test('Russian station name fallback resolves unambiguous city stations and ignores personal names', () => {
  assert.equal(resolveRussianStationNameCity({ countrycode: 'RU', state: '', name: 'Comedy радио Сыктывкар 100.8 FM' })?.name, 'Syktyvkar');
  assert.equal(resolveRussianStationNameCity({ countrycode: 'RU', state: '', name: 'Comedy Radio Irkutsk' })?.name, 'Irkutsk');
  assert.equal(resolveRussianStationNameCity({ countrycode: 'RU', state: '', name: 'Питер FM - Санкт-Петербург 100.9 МГц' })?.name, 'Saint Petersburg');
  assert.equal(resolveRussianStationNameCity({ countrycode: 'RU', state: '', name: 'Владимир Высоцкий' }), null);
  assert.equal(resolveRussianStationNameCity({ countrycode: 'RU', state: '', name: 'Русское Радио' }), null);
  assert.equal(resolveRussianStationNameCity({ countrycode: 'RU', state: 'Some Oblast', name: 'Comedy Radio Irkutsk' }), null);
});

test('points expose city and region precision separately, preserve explicit coordinates, and reject bogus Antarctica coords', () => {
  const station = (id: string, extra: Partial<CatalogStation> = {}): CatalogStation => ({
    stationuuid: id, name: 'Moscow Radio', country: 'Russia', countrycode: 'RU', state: 'Moscow',
    geo_lat: null, geo_long: null, tags: 'jazz', url: '', url_resolved: '', homepage: '', favicon: '',
    language: '', codec: '', bitrate: 0, ...extra
  });
  const input = [
    station('city'),
    station('exact', { geo_lat: 55.8, geo_long: 37.6 }),
    station('region', { name: 'Ural Wave', state: "Sverdlovskaja oblast'" }),
    station('nameCity', { name: 'Comedy Radio Irkutsk', state: '' }),
    station('bogusPole', { name: 'Radio Caprice', state: 'Pangea', geo_lat: -82.5, geo_long: 1.9 }),
    station('unknown', { name: 'Unknown Radio', state: '' })
  ];
  const before = structuredClone(input);
  const response = buildPointsResponse(input);
  assert.equal(response.mappedStations, 1);
  assert.equal(response.totalStations, 6);
  const [city, exact, region, nameCity, bogusPole, unknown] = response.items;
  assert.equal(city?.lat, undefined);
  assert.equal(city?.cityLocation?.geonameId, 524901);
  assert.equal(exact?.cityLocation, undefined);
  assert.equal(exact?.lat, 55.8);
  assert.equal(region?.lat, undefined);
  assert.equal(region?.cityLocation, undefined);
  assert.equal(region?.regionLocation?.name, 'Sverdlovsk Oblast');
  assert.equal(nameCity?.cityLocation?.name, 'Irkutsk');
  assert.equal(bogusPole?.lat, undefined);
  assert.equal(bogusPole?.lon, undefined);
  assert.equal(unknown?.cityLocation, undefined);
  assert.equal(unknown?.regionLocation, undefined);
  assert.equal(unknown?.lat, undefined);
  assert.deepEqual(input, before);
});
