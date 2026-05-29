declare module "tar-fs" {
  import type { Readable } from "stream";

  interface PackOptions {
    ignore?: (name: string) => boolean;
    entries?: string[];
    dereference?: boolean;
  }

  function pack(dir: string, options?: PackOptions): Readable;
  function extract(dir: string, options?: PackOptions): Readable;

  export { pack, extract };
  export default { pack, extract };
}
