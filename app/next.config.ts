import type { NextConfig } from "next";

const config: NextConfig = {
  transpilePackages: ["@cairn/lib"],
  serverExternalPackages: ["@sqds/multisig", "@ellipsis-labs/rise"],
  turbopack: {},
};
export default config;
