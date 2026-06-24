import { GenericProviderAdapter } from './generic.js';

export class IceyeProviderAdapter extends GenericProviderAdapter {
  constructor() { super('iceye'); }

  describe() {
    return { id: 'iceye', label: 'ICEYE Open SAR', supportsDerivedCog: false };
  }

  getFootprintStyle() {
    return { color: '#38bdf8', fillColor: '#38bdf8' };
  }
}
