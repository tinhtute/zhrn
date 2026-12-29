box('task', 150, 210, 'Your task', 'violet')
box('router', 540, 210, '/poteto', 'orange')
box('research', 960, 60, 'Research', 'light-blue')
box('fix', 960, 210, 'Bug fix', 'light-blue')
box('ship', 960, 360, 'Shipping', 'light-blue')
box('sources', 1360, 60, 'Findings', 'green')
box('tests', 1360, 210, 'Tested fix', 'green')
box('release', 1360, 360, 'Release', 'green')
link('task', 'router', 'grey', {label: 'describe'})
for (const [route, result] of [['research','sources'], ['fix','tests'], ['ship','release']]) {
  link('router', route)
  link(route, result, 'green')
}
return await finish()
