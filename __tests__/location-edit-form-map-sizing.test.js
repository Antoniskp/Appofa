/** @jest-environment <rootDir>/jest-jsdom-env.js */

const React = require('react');
const { act } = require('react');
const { createRoot } = require('react-dom/client');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

jest.mock('next/dynamic', () => {
  return () => {
    const React = require('react');
    return function DynamicMapStub(props) {
      global.__locationEditMapProps = global.__locationEditMapProps || [];
      global.__locationEditMapProps.push(props);
      return React.createElement('div', {
        'data-testid': 'dynamic-map-stub',
        className: props.className,
      });
    };
  };
});

jest.mock('@/components/LocationSectionManager', () => () => null);
jest.mock('@/components/LocationRoleManager', () => () => null);
jest.mock('@/components/locations/LocationModeratorManager', () => () => null);
jest.mock('@/components/locations/LocationBoundaryGeoJsonField', () => () => null);
jest.mock('@/lib/api', () => ({ locationAPI: { getAll: jest.fn(), uploadImage: jest.fn() } }));
jest.mock('@/lib/api/locations', () => ({
  electoralDistrictAPI: {
    getMunicipalityDistricts: jest.fn(),
    addMapping: jest.fn(),
    removeMapping: jest.fn(),
  },
}));
jest.mock('@/components/ToastProvider', () => ({
  useToast: () => ({ success: jest.fn(), error: jest.fn() }),
}));

const LocationEditForm = require('../components/locations/LocationEditForm').default;
const { locationAPI } = require('@/lib/api');
const { electoralDistrictAPI } = require('@/lib/api/locations');

describe('LocationEditForm map sizing', () => {
  test('uses updated map sizing classes for coordinate and viewport pickers', async () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    global.__locationEditMapProps = [];

    await act(async () => {
      root.render(
        React.createElement(LocationEditForm, {
          location: { id: 1, name: 'Greece' },
          editedData: {
            name: 'Greece',
            name_local: 'Ελλάδα',
            code: 'GR',
            lat: '',
            lng: '',
            wikipedia_url: '',
            boundary_geojson: null,
            boundary_color: '',
            map_default_center_lat: '',
            map_default_center_lng: '',
            map_default_zoom: '',
          },
          isSaving: false,
          onSave: jest.fn(),
          onCancel: jest.fn(),
          onInputChange: jest.fn(),
          onImageUploaded: jest.fn(),
          onBoundaryValidationChange: jest.fn(),
        })
      );
    });

    const mapClassNames = global.__locationEditMapProps.map((p) => p.className);
    expect(mapClassNames).toContain('h-[300px] w-full rounded-xl overflow-hidden sm:h-[340px]');
    expect(mapClassNames.filter((c) => c === 'h-[300px] w-full rounded-xl overflow-hidden sm:h-[340px]')).toHaveLength(2);

    await act(async () => { root.unmount(); });
    container.remove();
  });
});

test('links and unlinks an electoral district directly from the municipality editor', async () => {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  const district = { id: 490, name: 'Kefalonia', name_local: 'Κεφαλληνίας', type: 'electoral_district' };
  const districtLookup = { success: true, districts: [{ ...district, mappingId: 1 }] };
  const emptyLookup = { success: true, districts: [] };
  const onSave = jest.fn();
  const buttons = () => [...container.querySelectorAll('button')];

  jest.useFakeTimers();
  try {
    locationAPI.getAll.mockResolvedValue({ success: true, locations: [district] });
    electoralDistrictAPI.getMunicipalityDistricts
      .mockResolvedValueOnce(emptyLookup)
      .mockResolvedValueOnce(districtLookup)
      .mockResolvedValueOnce(emptyLookup);
    electoralDistrictAPI.addMapping.mockResolvedValue({ success: true });
    electoralDistrictAPI.removeMapping.mockResolvedValue({ success: true });

    await act(async () => root.render(<LocationEditForm
      location={{ id: 77, name: 'Ithaca', type: 'municipality' }}
      editedData={{ lat: '', lng: '' }}
      onSave={onSave}
      onInputChange={jest.fn()}
    />));
    const manager = container.querySelector('fieldset');
    expect(manager.textContent).toContain('No electoral districts linked.');

    await act(async () => buttons().find(button => button.textContent.includes('Select an electoral district')).click());
    await act(async () => jest.runOnlyPendingTimers());
    await act(async () => buttons().find(button => button.textContent.includes('Κεφαλληνίας')).click());
    await act(async () => buttons().find(button => button.textContent === 'Link district').click());
    expect(electoralDistrictAPI.addMapping).toHaveBeenCalledWith(77, 490);
    expect(manager.querySelector('li').textContent).toContain('Κεφαλληνίας');

    await act(async () => manager.querySelector('[aria-label="Unlink Κεφαλληνίας"]').click());
    expect(electoralDistrictAPI.removeMapping).toHaveBeenCalledWith(77, 1);
    expect(manager.textContent).toContain('No electoral districts linked.');
    expect(onSave).not.toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
    container.remove();
    jest.useRealTimers();
  }
});
