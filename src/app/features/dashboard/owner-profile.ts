type Fields = Record<string, unknown>;
export interface ProfileGroup {
  heading: string;
  rows: { label: string; value: string }[];
}

function text(value: unknown): string {
  return typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';
}

// Only expose fields from the approved profile for the current owner's workspace.
export function ownerProfile(profile: Fields, userId: string, role: string): ProfileGroup[] | undefined {
  if (role !== 'owner' || !userId || profile['owner_user_id'] !== userId) return undefined;
  const read = (...keys: string[]) => keys.map(key => text(profile[key])).find(Boolean) || '';
  const address = profile['address'];
  const parts = address && typeof address === 'object' ? address as Fields : {};
  const location = text(address) || [...new Set([
    'shop_number', 'building_name', 'street', 'line1', 'line2', 'landmark',
    'locality', 'village', 'city', 'district', 'state', 'postal_code', 'pincode', 'country'
  ].map(key => text(parts[key])).filter(Boolean))].join(', ');
  const group = (heading: string, values: Record<string, string>): ProfileGroup => ({
    heading,
    rows: Object.entries(values).filter(([,value]) => value).map(([label,value]) => ({label,value}))
  });
  const pan = read('pan_number', 'pan');
  return [
    group('Business details', {
      'Trading name': read('business_name'),
      'Legal name': read('legal_name'),
      'Business type': read('business_type').replace(/_/g, ' ').replace(/^./, c => c.toUpperCase()),
      'Tagline': read('tagline'),
      'Established': read('established_year')
    }),
    group('Contact and address', {
      'Contact person': read('contact_name', 'proprietor_name'),
      'Phone': read('phone'),
      'Alternate phone': read('alternate_phone'),
      'WhatsApp': read('whatsapp_number'),
      'Business email': read('business_email', 'email'),
      'Website': read('website'),
      'Shop address': location
    }),
    group('Registrations', {
      'GSTIN': read('gst_number', 'gstin'),
      'PAN': pan ? '******' + pan.slice(-4) : '',
      'BIS registration': read('bis_registration_number'),
      'Trade licence': read('trade_licence_number')
    })
  ].filter(section => section.rows.length);
}
