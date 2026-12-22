import { VIEWS, scenario } from '../harness.ts'
import { play } from '../solo.ts'

await scenario((context) => play(context, VIEWS.desktop))
