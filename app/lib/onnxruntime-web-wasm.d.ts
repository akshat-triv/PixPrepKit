declare module 'onnxruntime-web/wasm' {
  export interface Tensor {
    readonly data: Float32Array | Uint8Array | Int32Array
    readonly dims: readonly number[]
    dispose(): void
  }
  export interface TensorConstructor {
    new (type: 'float32', data: Float32Array, dims: readonly number[]): Tensor
  }
  export interface InferenceSession {
    readonly inputNames: readonly string[]
    readonly outputNames: readonly string[]
    run(feeds: Record<string, Tensor>): Promise<Record<string, Tensor>>
    release(): Promise<void>
  }
  export const env: {
    wasm: {
      wasmPaths?: string
      numThreads?: number
      proxy?: boolean
    }
  }
  export const Tensor: TensorConstructor
  export const InferenceSession: {
    create(
      buffer: Uint8Array,
      options?: { executionProviders?: string[]; graphOptimizationLevel?: string },
    ): Promise<InferenceSession>
  }
}
