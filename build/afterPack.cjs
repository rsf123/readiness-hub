const { execFileSync } = require('node:child_process');

/**
 * AD-HOC SIGN AN UNSIGNED macOS BUILD, or it will not run at all.
 *
 * Apple silicon does not merely *warn* about an invalid signature — the kernel refuses to exec
 * the binary. And packaging necessarily invalidates the signature Electron ships with: the
 * binary is renamed, Info.plist is replaced, the asar is injected. Skip signing and you get an
 * app that dies the instant it launches, with no window, no dialog, no crash report and nothing
 * on stdout. It looks exactly like a hang.
 *
 * Ad-hoc (`--sign -`) is not a substitute for a Developer ID: it does not clear Gatekeeper, and
 * a downloaded copy will still be quarantined. It only makes the bits RUNNABLE. When CSC_LINK is
 * present, real signing happens later and this step steps aside.
 */
exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'darwin') return;
  if (process.env.CSC_LINK) return; // a real identity is configured — leave it to electron-builder

  // DO NOT sign the per-arch intermediates of a universal build. electron-builder builds the x64
  // and arm64 apps into `*-universal-<arch>-temp` dirs, then merges them with @electron/universal,
  // which REQUIRES their non-binary files (notably each framework's _CodeSignature/CodeResources)
  // to be byte-identical. Ad-hoc signing each arch first makes those signatures differ and the
  // merge aborts ("Expected all non-binary files to have identical SHAs"). We sign the MERGED app
  // instead — afterPack fires again for the final `mac-universal` output, which has no `-temp`.
  if (context.appOutDir.includes('-temp')) return;

  const app = `${context.appOutDir}/${context.packager.appInfo.productFilename}.app`;
  execFileSync('codesign', ['--force', '--deep', '--sign', '-', app], { stdio: 'inherit' });
  console.log(`  • ad-hoc signed   ${app} (unsigned build — runnable, but Gatekeeper will warn)`);
};
