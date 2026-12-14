const FIRST_SLICE_ROOM_LAYOUTS = Object.freeze({
  2: Object.freeze({
    solid: Object.freeze([{ x: 0, y: 15, width: 32, height: 3 }]),
    oneWay: Object.freeze([
      { x: 8, y: 13, width: 5 },
      { x: 15, y: 13, width: 6 },
      { x: 23, y: 13, width: 5 },
    ]),
  }),
  3: Object.freeze({
    solid: Object.freeze([{ x: 0, y: 15, width: 32, height: 3 }]),
    oneWay: Object.freeze([
      { x: 5, y: 13, width: 5 },
      { x: 22, y: 13, width: 5 },
    ]),
  }),
  4: Object.freeze({
    solid: Object.freeze([{ x: 0, y: 15, width: 32, height: 3 }]),
    oneWay: Object.freeze([]),
  }),
});

export function getFirstSliceRoomLayout(roomNumber) {
  return FIRST_SLICE_ROOM_LAYOUTS[roomNumber] ?? null;
}
