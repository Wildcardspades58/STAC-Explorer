import { GenericProviderAdapter } from './generic.js';
import { UmbraProviderAdapter } from './umbra.js';
import { IceyeProviderAdapter } from './iceye.js';

const adapters = {
  generic: new GenericProviderAdapter(),
  umbra: new UmbraProviderAdapter(),
  iceye: new IceyeProviderAdapter()
};

export function getAdapter(providerId) {
  return adapters[providerId] || adapters.generic;
}
