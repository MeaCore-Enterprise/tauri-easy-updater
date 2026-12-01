import Prism from 'prismjs';

Prism.manual = true;
(globalThis as unknown as { Prism: typeof Prism }).Prism = Prism;

export default Prism;
