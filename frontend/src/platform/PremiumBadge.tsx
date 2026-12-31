import { useEffect, useState } from 'react'
import { BadgeCheck } from 'lucide-react'
import { supabase } from '../lib/supabase'

export function PremiumBadge({ userId }: { userId?: string | null }) {
  const [premium,setPremium]=useState(false)
  useEffect(()=>{
    let live=true
    if(!userId){setPremium(false);return}
    void supabase.from('verified_badges').select('kind').eq('user_id',userId).eq('kind','premium').maybeSingle()
      .then(({data,error})=>{if(live)setPremium(!error&&Boolean(data))})
    return ()=>{live=false}
  },[userId])
  return premium?<span className="kiki-premium-badge" title="KikiChat Premium" aria-label="KikiChat Premium"><BadgeCheck size={15}/><span>KikiChat Premium</span></span>:null
}
