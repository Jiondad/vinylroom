// Save-only candidate: reuse the v172 production builder, with a fresh UI namespace.
import {spawnSync} from 'node:child_process';import {createHash} from 'node:crypto';
import {readFile,writeFile,rename} from 'node:fs/promises';
const build=spawnSync(process.execPath,['scripts/admin-integration-release.mjs'],{stdio:'inherit'});if(build.status!==0)process.exit(build.status||1);
for(const root of ['out','output/next-player-release/dist']){
 const html=await readFile(root+'/index.html','utf8'),previous=html.match(/releases\/([^/"']+)\/entry\.js/)?.[1];if(!previous)throw Error('Release missing');
 const hash=createHash('sha256').update(previous).update(await readFile(root+'/tag-editor-ui.html'));
 for(const name of ['tag-editor-cover-draft.js','tag-editor-cover-draft.css','admin-center.js','artist-master-identity.js','artist-master-identity.css','ai-operation-status.js','admin-center.css','tag-editor-host.js','tag-editor-plan.js','tag-editor-draft.js','tag-editor-ui.js','tag-editor-ui.css','button-system.js','button-system.css','design-v2.css','reference-ui.js','reference-ui.css','presentation.js','ui-polish.js','ui-polish.css','back-to-top.js','back-to-top.css','header-actions.js','header-actions.css','playlists.js','app-index.js','artist-gallery.js','artist-image-core.js','artist-home.js','artist-identity-navigation.js','artist-identity-editor.js','navigation-history.js','artist-home.css','artist-category-counts.js','artist-metadata.js','artist-relations.js','artist-members.js','artist-relationship-links.js','artist-profile-editor.js','artist-experience.css','artist-index-policy.js','album-track-taps.js','track-taps.js','random-mobile-actions.js','top100-ui.js','catalog-links.js','media.js','player.js','mobile-player.js','ai-proposal-review.js'])hash.update(await readFile(root+'/releases/'+previous+'/'+name));
 const release='header-actions-'+hash.digest('hex').slice(0,12);await rename(root+'/releases/'+previous,root+'/releases/'+release);await writeFile(root+'/index.html',html.replaceAll(previous,release));
 console.log('Shared header candidate, not published:',release);
}

