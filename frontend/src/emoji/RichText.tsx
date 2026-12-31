import { parseRichText } from './rich-text'
import './emoji.css'
export function RichText({text}:{text:string}) {
 return <span className="kiki-rich">{parseRichText(text).map((part,i)=>part.kind==='gif'?<img key={i} className="kiki-inline-gif" src={part.text} alt="GIF" loading="lazy" referrerPolicy="no-referrer"/>:part.kind==='bold'?<strong key={i}>{part.text}</strong>:part.kind==='italic'?<em key={i}>{part.text}</em>:part.kind==='underline'?<u key={i}>{part.text}</u>:part.kind==='strike'?<s key={i}>{part.text}</s>:part.kind==='code'?<code key={i}>{part.text}</code>:part.kind==='quote'?<span key={i} className="kiki-quote">{part.text}</span>:part.text)}</span>
}
