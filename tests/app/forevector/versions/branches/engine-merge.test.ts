import { versionsEngine } from '@/app/forevector/versions/ports'

import { mergeSuite } from './merge-suite'

mergeSuite('merging with the versions engine', () => versionsEngine)
