import {readFileSync,writeFileSync,existsSync} from 'node:fs'
const path='../Shinobi-Match-Control/drizzle/'
const items={ninjas:{},scrolls:{},summons:{}}
for (const [,id,name,grade] of readFileSync(path+'0008_ninja_catalog.sql','utf8').matchAll(/\('(\d+)_headshot', '([^']+)', '([SABC])'/g))
  items.ninjas[name]=[items.ninjas[name]?null:id,grade]
for (const [,kind,id,name] of readFileSync(path+'0009_catalog_cleanup.sql','utf8').matchAll(/\('(scrolls|summons)', 'hub:(\d+)', '([^']+)'/g))
  items[kind][name]=[id]
for(const [k,count] of Object.entries({ninjas:497,scrolls:57,summons:58})){
  if(Object.keys(items[k]).length!==count)throw Error(k+' '+Object.keys(items[k]).length)
  for(const [id] of Object.values(items[k]))if(id&&!existsSync('web/catalog/'+k+'/'+id+'.webp'))throw Error(k+id)
}
writeFileSync('web/items.json',JSON.stringify(items))
