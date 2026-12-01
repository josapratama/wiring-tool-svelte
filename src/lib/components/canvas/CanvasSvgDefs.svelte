<script>
  export let svgVx = 0
  export let svgVy = 0
  export let svgVscale = 1
</script>

    <defs>
      <!-- EasyEDA Dot Grid (Dark) -->
      <pattern id="grid-dots-sm" width="20" height="20" patternUnits="userSpaceOnUse"
        patternTransform="translate({svgVx},{svgVy}) scale({svgVscale})">
        <circle cx="10" cy="10" r="1.1" fill="#334155"/>
      </pattern>
      <pattern id="grid-dots" width="100" height="100" patternUnits="userSpaceOnUse"
        patternTransform="translate({svgVx},{svgVy}) scale({svgVscale})">
        <rect width="100" height="100" fill="url(#grid-dots-sm)"/>
        <circle cx="10" cy="10" r="1.8" fill="#64748b"/>
      </pattern>

      <!-- EasyEDA Dot Grid (Light) -->
      <pattern id="grid-dots-sm-light" width="20" height="20" patternUnits="userSpaceOnUse"
        patternTransform="translate({svgVx},{svgVy}) scale({svgVscale})">
        <circle cx="10" cy="10" r="1.1" fill="#cbd5e1"/>
      </pattern>
      <pattern id="grid-dots-light" width="100" height="100" patternUnits="userSpaceOnUse"
        patternTransform="translate({svgVx},{svgVy}) scale({svgVscale})">
        <rect width="100" height="100" fill="#f8fafc"/>
        <rect width="100" height="100" fill="url(#grid-dots-sm-light)"/>
        <circle cx="10" cy="10" r="1.8" fill="#94a3b8"/>
      </pattern>

      <!-- Traditional Line Grid (Dark) -->
      <pattern id="grid-sm" width="20" height="20" patternUnits="userSpaceOnUse"
        patternTransform="translate({svgVx},{svgVy}) scale({svgVscale})">
        <path d="M 20 0 L 0 0 0 20" fill="none" stroke="#1c1c38" stroke-width="0.5"/>
      </pattern>
      <pattern id="grid-lg" width="100" height="100" patternUnits="userSpaceOnUse"
        patternTransform="translate({svgVx},{svgVy}) scale({svgVscale})">
        <rect width="100" height="100" fill="url(#grid-sm)"/>
        <path d="M 100 0 L 0 0 0 100" fill="none" stroke="#28284a" stroke-width="1"/>
      </pattern>

      <!-- Traditional Line Grid (Light) -->
      <pattern id="grid-sm-light" width="20" height="20" patternUnits="userSpaceOnUse"
        patternTransform="translate({svgVx},{svgVy}) scale({svgVscale})">
        <path d="M 20 0 L 0 0 0 20" fill="none" stroke="#e2e8f0" stroke-width="0.5"/>
      </pattern>
      <pattern id="grid-light" width="100" height="100" patternUnits="userSpaceOnUse"
        patternTransform="translate({svgVx},{svgVy}) scale({svgVscale})">
        <rect width="100" height="100" fill="#f8fafc"/>
        <rect width="100" height="100" fill="url(#grid-sm-light)"/>
        <path d="M 100 0 L 0 0 0 100" fill="none" stroke="#cbd5e1" stroke-width="1"/>
      </pattern>
      <filter id="sel-glow">
        <feGaussianBlur stdDeviation="4" result="b"/>
        <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
      </filter>
    </defs>
