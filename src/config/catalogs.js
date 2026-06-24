export const APP_VERSION = '4.0.0';

export const CATALOG_PRESETS = [
  {
    id: 'umbra-open-sar',
    name: 'Umbra Open SAR',
    provider: 'umbra',
    type: 'static-catalog',
    url: 'https://s3.us-west-2.amazonaws.com/umbra-open-data-catalog/stac/catalog.json',
    browserUrl: 'https://radiantearth.github.io/stac-browser/#/external/s3.us-west-2.amazonaws.com/umbra-open-data-catalog/stac/catalog.json',
    referenceUrls: [
      ['Direct STAC JSON', 'https://s3.us-west-2.amazonaws.com/umbra-open-data-catalog/stac/catalog.json'],
      ['Radiant STAC Browser', 'https://radiantearth.github.io/stac-browser/#/external/s3.us-west-2.amazonaws.com/umbra-open-data-catalog/stac/catalog.json'],
      ['AWS Open Data Registry', 'https://registry.opendata.aws/umbra-open-data/'],
      ['S3 Website Browser', 'http://umbra-open-data-catalog.s3-website.us-west-2.amazonaws.com/'],
      ['S3 REST Endpoint', 'https://umbra-open-data-catalog.s3.amazonaws.com/']
    ],
    capabilities: {
      footprints: true,
      previews: true,
      directCog: true,
      providerDerivedCog: true,
      bucketListing: true
    },
    notes: 'Open SAR data with GEC GeoTIFFs, NITF products, CPHD, and metadata. Umbra adapter can derive full GEC URLs when STAC assets are incomplete.'
  },
  {
    id: 'iceye-open-sar',
    name: 'ICEYE Open SAR',
    provider: 'iceye',
    type: 'static-collection',
    url: 'https://iceye-open-data-catalog.s3.amazonaws.com/collections/iceye-sar.json',
    browserUrl: 'https://radiantearth.github.io/stac-browser/#/external/iceye-open-data-catalog.s3.amazonaws.com/collections/iceye-sar.json',
    referenceUrls: [
      ['Collection JSON', 'https://iceye-open-data-catalog.s3.amazonaws.com/collections/iceye-sar.json'],
      ['Radiant STAC Browser', 'https://radiantearth.github.io/stac-browser/#/external/iceye-open-data-catalog.s3.amazonaws.com/collections/iceye-sar.json'],
      ['ICEYE Open Data Program', 'https://iceye-ltd.github.io/product-documentation/6.0.6/opendata/opendata/'],
      ['ICEYE Open Data Initiative', 'https://www.iceye.com/open-data-initiative']
    ],
    capabilities: {
      footprints: true,
      previews: true,
      directCog: true,
      providerDerivedCog: false,
      bucketListing: false
    },
    notes: 'Generic STAC asset mode. Shows previews and streams COG/TIFF assets only when the STAC item exposes them directly.'
  },
  {
    id: 'maxar-open-data',
    name: 'Maxar Open Data',
    provider: 'generic',
    type: 'static-catalog',
    url: 'https://maxar-opendata.s3.amazonaws.com/events/catalog.json',
    browserUrl: 'https://radiantearth.github.io/stac-browser/#/external/maxar-opendata.s3.amazonaws.com/events/catalog.json',
    referenceUrls: [
      ['Catalog JSON', 'https://maxar-opendata.s3.amazonaws.com/events/catalog.json'],
      ['AWS Registry', 'https://registry.opendata.aws/maxar-open-data/']
    ],
    capabilities: {
      footprints: true,
      previews: true,
      directCog: false,
      providerDerivedCog: false,
      bucketListing: false
    },
    notes: 'Static STAC catalog with optical open-data events. Usually preview/display oriented rather than raw SAR COG streaming.'
  },
  {
    id: 'earth-search-v1',
    name: 'Element 84 Earth Search',
    provider: 'generic',
    type: 'stac-api',
    url: 'https://earth-search.aws.element84.com/v1/',
    browserUrl: 'https://stacindex.org/catalogs/earth-search',
    referenceUrls: [
      ['STAC API Root', 'https://earth-search.aws.element84.com/v1/'],
      ['STAC Index', 'https://stacindex.org/catalogs/earth-search']
    ],
    capabilities: {
      footprints: true,
      previews: true,
      directCog: true,
      providerDerivedCog: false,
      bucketListing: false
    },
    notes: 'STAC API mode. v4 can inspect collections and direct item links; full search UI is planned for v4.1.'
  },
  {
    id: 'custom',
    name: 'Custom STAC URL',
    provider: 'generic',
    type: 'custom',
    url: '',
    browserUrl: '',
    referenceUrls: [],
    capabilities: {
      footprints: true,
      previews: true,
      directCog: true,
      providerDerivedCog: false,
      bucketListing: false
    },
    notes: 'Paste any public STAC Catalog, Collection, Item, STAC API root, or Radiant STAC Browser external URL.'
  }
];

export function getPreset(id) {
  return CATALOG_PRESETS.find(p => p.id === id) || CATALOG_PRESETS[0];
}
