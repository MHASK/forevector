<script setup lang="ts">
import {
  Body,
  Button,
  Container,
  Head,
  Heading,
  // eslint-disable-next-line @open-pencil/structure/no-mixed-case-acronym-identifiers -- Upstream export spelling.
  Html as HTML,
  Img,
  Link,
  Preview,
  Section,
  Text
} from '@vue-email/components'

import { LOGO_PATH, styles } from './brand'
import { useEmailLocalization } from './localization'

/**
 * The branded email every OpenPencil service sends, in its reader's language and direction: a
 * heading, the paragraphs in the default slot, one button, and small print in `note`.
 */
const { preview, heading, action } = defineProps<{
  /** The line mail clients show beside the subject. */
  preview: string
  heading: string
  /** The one thing the email asks the reader to do, if there is one. */
  action?: { label: string; url: string }
}>()

const { locale, dir, t, server } = useEmailLocalization()
</script>

<template>
  <HTML :lang="locale" :dir="dir">
    <Head />
    <Preview>{{ preview }}</Preview>
    <Body :style="styles.body">
      <Container :style="styles.card">
        <!-- Forevector: the logo and the footer's link come from the server sending it. -->
        <Img
          v-if="server"
          :src="`${server.url}${LOGO_PATH}`"
          :width="44"
          :height="44"
          alt="Forevector"
          :style="styles.logo"
        />
        <Heading as="h1" :style="styles.heading">{{ heading }}</Heading>
        <slot />
        <Section v-if="action" :style="styles.action">
          <Button :href="action.url" :style="styles.button">{{ action.label }}</Button>
        </Section>
        <Text v-if="$slots.note" :style="styles.note"><slot name="note" /></Text>
      </Container>
      <Text :style="styles.footer">
        {{ t.footer
        }}<template v-if="server">
          · <Link :href="server.url" :style="styles.footerLink">{{ server.host }}</Link></template
        >
      </Text>
    </Body>
  </HTML>
</template>
