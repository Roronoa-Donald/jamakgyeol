'use strict';
const fs = require('node:fs');
const path = require('node:path');
const load = file => fs.readFileSync(path.join(__dirname,file),'utf8');
const page = load('index.html')
  .replace('<link rel="stylesheet" href="style.css">',()=>'<style>'+load('style.css')+'</style>')
  .replace(/<script src="(core|ui)\.js"><\/script>/g,(_,name)=>'<script>'+load(name+'.js')+'</script>');
if (/script src=|link rel="stylesheet"/.test(page)) throw new Error('Incomplete bundle');
fs.writeFileSync(process.argv[2] || 'jamakgyeol.html',page);
