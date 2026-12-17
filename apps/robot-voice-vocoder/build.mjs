// node build.mjs <empty export directory> creates a portable offline page.
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
const dest=process.argv[2];
if(!dest)throw Error('Provide an output directory');
const read=f=>readFileSync(new URL(f,import.meta.url),'utf8');
const src=f=>read(f).replace(/^import .*$/gm,'').replace(/^export /gm,'');
const engine=src('engine.js')+'\n'+src('voice.js');
const worklet=engine+'\n'+src('voice-worklet.js');
const ui=src('voice-ui.js').replace(/new URL\(['"]\.\/voice-worklet\.js['"],\s*import\.meta\.url\)/,JSON.stringify('data:text/javascript;charset=utf-8,'+encodeURIComponent(worklet)));
const script='/*'+read('../../LICENSE')+'*/\n'+engine+'\n'+src('../../shared/wav-export.js')+'\n'+ui;
if(script.includes('import.meta'))throw Error('Worklet was not bundled');
const icon='data:image/svg+xml;base64,'+readFileSync(new URL('atelier.svg',import.meta.url)).toString('base64');
const html=read('index.html').replaceAll('atelier.svg',icon)
 .replace('<link rel="stylesheet" href="voice.css">',()=>'<style>'+read('voice.css')+'</style>')
 .replace('<script type=module src="voice-ui.js"></script>',()=>'<script type=module>'+script+'</script>');
mkdirSync(dest,{recursive:true});
writeFileSync(join(dest,'index.html'),html);
