import { Text, type Application } from 'pixi.js'

export function addHelloWorld(app: Application): void {
  const label = new Text({
    text: 'Hello world',
    style: {
      fontFamily: 'system-ui, sans-serif',
      fontSize: 48,
      fontWeight: 'bold',
      fill: 0xffffff,
    },
    anchor: 0.5,
  })
  app.stage.addChild(label)

  // The renderer's resize event reports CSS pixels once the new size is applied.
  const layout = (width: number, height: number) => label.position.set(width / 2, height / 2)
  layout(app.screen.width, app.screen.height)
  app.renderer.on('resize', layout)
}
