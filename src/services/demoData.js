export const demoRoute = {
  id: 'ROUTE-LAKE-01',
  name: 'Lake Road Campus Loop',
  stops: [
    {
      id: 'stop-1',
      name: 'Main Gate',
      address: 'College main gate',
      lat: 24.5712,
      lng: 73.6915,
      timeLabel: '07:40 AM',
    },
    {
      id: 'stop-2',
      name: 'City Circle',
      address: 'Near City Circle bus shelter',
      lat: 24.5751,
      lng: 73.698,
      timeLabel: '07:52 AM',
    },
    {
      id: 'stop-3',
      name: 'Lake View Stop',
      address: 'Lake road crossing',
      lat: 24.5795,
      lng: 73.7045,
      timeLabel: '08:05 AM',
    },
    {
      id: 'stop-4',
      name: 'Engineering Block',
      address: 'North campus entry',
      lat: 24.5842,
      lng: 73.7112,
      timeLabel: '08:18 AM',
    },
  ],
}

export const demoStudent = {
  id: 'demo-student',
  name: 'Student',
  email: 'student@college.edu',
  studentCode: 'STU-DEMO',
  busId: 'BUS001',
  routeId: 'ROUTE001',
  pinnedStopId: 'stop-2',
  stopAlias: 'City Circle',
  customPin: null,
}

export const demoBusStart = {
  busId: 'BUS001',
  routeId: 'ROUTE001',
  lat: 24.5173838,
  lng: 73.7513964,
  speedKmh: 24,
  status: 'EN_ROUTE',
  statusLabel: 'EN ROUTE',
  updatedAt: Date.now(),
  updatedAgo: 'Just now',
}
