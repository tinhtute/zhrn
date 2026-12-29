box('owner', 160, 70, 'Owner', 'violet')
box('lead', 650, 70, 'Lead', 'orange')
box('observer', 1140, 70, 'Supervisor', 'light-red')
box('peer1', 360, 400, 'Peer A', 'green')
box('peer2', 940, 400, 'Peer B', 'green')
link('owner', 'lead', 'grey', {label:'sets goals'})
link('observer', 'lead', 'grey', {label:'asks (optional)'})
for (const [peer, bend] of [['peer1',66], ['peer2',-66]]) {
  link('lead', peer, 'grey', {label:'brief', bend})
  link(peer, 'lead', 'blue', {label:'evidence', bend})
}
return await finish()
