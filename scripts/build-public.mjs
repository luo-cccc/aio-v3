import { buildSite } from "./lib/repository.mjs";

async function main() {
  const args = process.argv.slice(2);
  let requestedOutput = "public";

  if (args.length > 0) {
    if (args.length !== 2 || args[0] !== "--output" || !args[1]) {
      throw new Error("Usage: node scripts/build-public.mjs [--output public|.tmp/releases/<name>]");
    }
    requestedOutput = args[1];
  }

  const result = await buildSite({ requestedOutput });
  console.log(`Release package ready: ${result.output}`);
  console.log(
    `Built ${result.pageCount} pages, ${result.assetCount} assets, ${result.files.length} total files (${(result.totalBytes / 1024 / 1024).toFixed(2)} MB).`
  );
  console.log(`Bundles: ${result.bundle.cssFile}, ${result.bundle.jsFile}`);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
