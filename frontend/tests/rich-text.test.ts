import { expect,test } from 'bun:test'
import { allowsRichInput,STYLES,formatSelection,parseRichText,gifToken,safeGifUrl } from '../src/emoji/rich-text'
import { GIFS,searchGifs } from '../src/emoji/gifs'
for(const [i,kind] of ['bold','italic','underline','strike','code','quote'].entries())test(`preserves and renders ${kind}`,()=>{const result=formatSelection('hello',0,5,STYLES[i]);expect(parseRichText(result.value)).toEqual([{kind,text:'hello'}])})
test('insertion preserves surrounding text',()=>expect(formatSelection('a hello z',2,7,STYLES[0]).value).toBe('a **hello** z'))
test('GIFs serialize into existing text columns',()=>{const url=GIFS[0].url;expect(parseRichText('Hi '+gifToken(url))).toEqual([{kind:'text',text:'Hi '},{kind:'gif',text:url}])})
test('unsafe media URLs remain plain text',()=>{for(const url of ['javascript:alert(1)','https://giphy.com.evil.test/file.gif','https://evil.test/file.gif','http://media.giphy.com/media/a/giphy.gif']){expect(safeGifUrl(url)).toBeNull();expect(gifToken(url)).toBe('')}})
test('curated search and recent filters',()=>{expect(GIFS.length).toBeGreaterThan(40);expect(searchGifs('cat','Animals').every(g=>g.name.toLowerCase().includes('cat'))).toBe(true);expect(searchGifs('','Recent',[GIFS[0].url])).toEqual([GIFS[0]]);expect(searchGifs('not-a-real-tag','Trending')).toEqual([])})

test("search bars are excluded, not captions mentioning search",()=>{expect(allowsRichInput("search","Search songs","Song or artist")).toBe(false);expect(allowsRichInput("text","","Search people")).toBe(false);expect(allowsRichInput("textarea","Caption","Add a caption. People can search for these words.")).toBe(true);expect(allowsRichInput("password","Password","")).toBe(false)})
