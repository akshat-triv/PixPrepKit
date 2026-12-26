declare const UPNG: {
  decode: (buffer: ArrayBuffer | Uint8Array) => {
    width: number
    height: number
    depth: number
    ctype: number
  }
  toRGBA8: (image: { width: number; height: number; depth: number }) => ArrayBuffer[]
  encode: (imgs: ArrayBuffer[], w: number, h: number, cnum: number) => ArrayBuffer
  quantize: (
    bufs: ArrayBuffer[],
    psize: number,
  ) => { bufs: ArrayBuffer[]; plte: Array<{ est?: { rgba?: number } }> }
}

export default UPNG
