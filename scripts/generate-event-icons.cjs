// A compact event tab mark using PowerPlay's approved palette.
// The supplied full event logo remains the primary identity.
const fs = require('node:fs');
const path = require('node:path');
const sharp = require(require.resolve('sharp', {paths:[path.join(__dirname,'../apps/api')]}));
const icon = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><clipPath id="tile"><rect width="64" height="64" rx="15"/></clipPath></defs><g clip-path="url(#tile)"><path fill="#FFCF36" d="M0 0h64v64H0z"/><path fill="#233958" fill-rule="evenodd" d="M19 12h15c11 0 17 6 17 16s-6 16-17 16h-4v9H19zm11 11v10h4c4 0 6-2 6-5s-2-5-6-5z"/><path fill="#D92535" d="M0 57h16v7H0z"/><path fill="#32854A" d="M16 57h16v7H16z"/><path fill="#486AAB" d="M32 57h16v7H32z"/><path fill="#6A347B" d="M48 57h16v7H48z"/></g></svg>';
async function main(){
  const sizes=[16,32,48],frames=await Promise.all(sizes.map(size=>sharp(Buffer.from(icon)).resize(size,size).png().toBuffer()));
  const header=Buffer.alloc(6+16*frames.length);header.writeUInt16LE(1,2);header.writeUInt16LE(frames.length,4);let offset=header.length;
  frames.forEach((frame,i)=>{const p=6+i*16;header[p]=sizes[i];header[p+1]=sizes[i];header.writeUInt16LE(1,p+4);header.writeUInt16LE(32,p+6);header.writeUInt32LE(frame.length,p+8);header.writeUInt32LE(offset,p+12);offset+=frame.length;});
  for(const app of ['web','client-web']){
    const root=path.join(__dirname,'../apps',app); const output=path.join(root,'public/event/icons');fs.mkdirSync(output,{recursive:true});
    fs.writeFileSync(path.join(root,'app/icon.svg'),icon);fs.writeFileSync(path.join(output,'powerplay-icon.svg'),icon);
    fs.writeFileSync(path.join(root,'app/favicon.ico'),Buffer.concat([header,...frames]));
    await sharp(Buffer.from(icon)).resize(180,180).flatten({background:'#FFCF36'}).png().toFile(path.join(root,'app/apple-icon.png'));
    for(const size of [192,512])await sharp(Buffer.from(icon)).resize(size,size).flatten({background:'#FFCF36'}).png().toFile(path.join(output,`icon-${size}.png`));
  }
  console.log('Generated PowerPlay favicons for terminal and participant portal.');
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});
