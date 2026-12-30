import type { Site } from './sites'

// Origins are the surveyed tower centers, not the centroids of the
// surrounding school and office wings. Plans use local east/south meters.
export const additionalSites:Site[]=[
  {
    id:'spruce-8',name:'8 Spruce Street',lat:40.710922831,lon:-74.005609044,angle:50.73,height:271.6,
    // The two short polygons wrapping the T in the survey are the school.
    plan:[[-23.4,-27.36],[20.36,-27.92],[35.51,28.07],[-25.05,27.33]],
  },
  {
    id:'leonard-56',name:'56 Leonard Street',lat:40.71764259,lon:-74.006258741,angle:30.8,height:250.2,
    // A tangent to the re-entrant corner preserves the L-shaped lot
    // next door when the map clipper looks for a separating facade.
    plan:[[-19.59,-17.54],[19.64,-17.35],[19.56,13.84],[14,13.84],[3.92,17.23],[-19.59,17.23]],
    pieces:[
      [[-19.59,-17.54],[19.64,-17.35],[19.56,13.84],[-19.59,13.84]],
      [[-19.59,13.84],[14,13.84],[3.92,17.23],[-19.59,17.23]],
    ],
  },
  {
    id:'pine-70',name:'70 Pine Street',lat:40.706436822,lon:-74.007673813,angle:37.75,height:290.2,
    // Cedar and Pine converge at Pearl. Leave the narrow party wall
    // jog against the Down Town Association building on the western end.
    plan:[[-42.37,-21.0],[34.25,-17.65],[33.33,17.57],[-42.37,19.21]],
  },
]
