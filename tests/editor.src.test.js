import Editor from '../src/plugins/editor';
import filter from '../src/utils/filter';

const create = function(options) {
    document.body.innerHTML = '<div id="myDiv"></div>';
    return Editor(document.getElementById('myDiv'), options || {});
}

const toolbarIcons = function(editor) {
    return Array.from(editor.el.querySelectorAll('.jeditor-toolbar .jtoolbar-item')).map(function(item) {
        return item.textContent.trim();
    });
}

describe('editor (source)', () => {
    test('setData, getData and reset', () => {
        let editor = create({ value: '<b>First</b>' });
        expect(editor.getData()).toContain('First');
        editor.setData('Second');
        expect(editor.getData()).toBe('Second');
        editor.reset();
        expect(editor.getData()).toBe('');
    });

    test('images of the content can be focused, deleted and resized', () => {
        let editor = create({ value: '<img src="data:image/png;base64,AAAA">' });
        expect(editor.editor.querySelector('img').getAttribute('tabindex')).toBe('900');

        editor.setData('<div>text <img src="data:image/png;base64,BBBB"></div>');
        let img = editor.editor.querySelector('img');
        expect(img.getAttribute('tabindex')).toBe('900');

        // Delete on the focused image removes it
        img.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }));
        expect(editor.editor.querySelector('img')).toBeNull();
        expect(editor.getData()).toContain('text');
    });

    test('editable false and setEditable', () => {
        let editor = create({ editable: false });
        expect(editor.editor.getAttribute('contenteditable')).toBe('false');
        expect(editor.el.classList.contains('jeditor-readonly')).toBe(true);

        editor.setEditable(true);
        expect(editor.editor.getAttribute('contenteditable')).toBe('true');
        expect(editor.el.classList.contains('jeditor-readonly')).toBe(false);
    });

    test('toolbar on top: table, clear formatting and the HTML view; compact and omit', () => {
        let icons = toolbarIcons(create({ toolbarOnTop: true }));
        expect(icons).toContain('table_view');
        expect(icons).toContain('format_clear');
        expect(icons).toContain('code');

        icons = toolbarIcons(create({ toolbarOnTop: true, toolbarCompact: true }));
        expect(icons).not.toContain('table_view');
        expect(icons).not.toContain('code');
        expect(icons).toContain('format_bold');

        let items = Editor.getDefaultToolbar({ options: { toolbarOnTop: true, toolbarOmit: ['undo', 'redo', 'font_family', 'superscript'] } });
        let names = items.map(function(item) { return item.content || item.name || item.type; });
        expect(names).not.toContain('undo');
        expect(names).not.toContain('font_family');
        expect(names).not.toContain('superscript');
        // No divisor left at the start or side by side
        expect(names[0]).not.toBe('divisor');
        for (let i = 1; i < names.length; i++) {
            expect(names[i] === 'divisor' && names[i - 1] === 'divisor').toBe(false);
        }
    });

    test('the HTML view goes through the filter', () => {
        let editor = create({ toolbarOnTop: true, value: '<div>Hello</div>' });
        editor.toggleHtml(true);
        expect(editor.isHtmlMode).toBe(true);
        expect(editor.htmlTextarea.value).toBe('<div>Hello</div>');

        editor.htmlTextarea.value = '<div>Bye<script>alert(1)</script><img src="x.png" onerror="alert(1)"></div>';
        // getData reads the source while it is open
        expect(editor.getData()).not.toContain('script');
        editor.toggleHtml(false);
        expect(editor.isHtmlMode).toBe(false);
        let html = editor.getData();
        expect(html).toContain('Bye');
        expect(html).not.toContain('script');
        expect(html).not.toContain('onerror');
    });

    test('clear formatting keeps the content', () => {
        let root = document.createElement('div');
        root.innerHTML = '<p style="color:red" class="x"><span style="font-size:20px">Hello</span> <b>world</b></p><h1>Title</h1>';
        Editor.clearFormatting(root);
        expect(root.innerHTML).toBe('<div>Hello <b>world</b></div><div>Title</div>');
    });

    test('attachments: loadFiles, getAttachments, getData and remove', () => {
        let onchange = jest.fn();
        let editor = create({ acceptFiles: true, onchange: onchange });
        editor.loadFiles([
            { name: 'report.pdf', url: 'https://example.com/report.pdf', size: 2048, type: 'application/pdf' },
            { name: 'sheet.xlsx', content: 'data:application/vnd.ms-excel;base64,AAAA', size: 10 },
        ]);
        let items = editor.el.querySelectorAll('.jsnippet-list-item');
        expect(items.length).toBe(2);
        expect(items[0].querySelector('.jsnippet-list-icon').textContent).toBe('picture_as_pdf');
        expect(items[0].querySelector('.jsnippet-list-size').textContent).toBe('2.0 KB');
        expect(items[0].querySelector('.jsnippet-list-open')).not.toBeNull();
        expect(items[1].querySelector('.jsnippet-list-open')).toBeNull();
        expect(editor.getData(true).attachments.length).toBe(2);

        items[1].querySelector('.jsnippet-list-remove').click();
        expect(editor.getAttachments().map(f => f.name)).toEqual(['report.pdf']);
        expect(onchange).toHaveBeenCalled();

        editor.reset();
        expect(editor.getAttachments().length).toBe(0);
        expect(editor.el.querySelectorAll('.jsnippet-list-item').length).toBe(0);
    });

    test('image menu: center and size in the attributes', () => {
        let editor = create({ value: '<img src="data:image/png;base64,AAAA" style="width: 50px">' });
        let img = editor.editor.querySelector('img');
        img.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 10, clientY: 10 }));

        let menu = editor.el.querySelector('.jeditor-image-context');
        expect(menu.style.display).toBe('block');

        menu.querySelector('[data-align="center"]').click();
        expect(img.getAttribute('align')).toBe('center');
        expect(img.style.display).toBe('block');
        expect(img.style.marginLeft).toBe('auto');
        expect(menu.querySelector('[data-align="center"]').classList.contains('active')).toBe(true);

        let width = menu.querySelector('[data-size="width"]');
        width.value = '120';
        width.dispatchEvent(new Event('input', { bubbles: true }));
        expect(img.getAttribute('width')).toBe('120');
        expect(img.style.width).toBe('');

        // A click outside closes it
        document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
        expect(menu.style.display).toBe('none');
    });

    test('column resize keeps the cells', () => {
        let editor = create({ value: '<table><tbody><tr><td>A</td><td>B</td></tr><tr><td>C</td><td>D</td></tr></tbody></table>' });
        let cell = editor.editor.querySelector('td');

        // jsdom has no layout: every rect is zero, so the pointer at x 0 is on the edge
        cell.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 0 }));
        expect(cell.style.cursor).toBe('col-resize');
        cell.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, clientX: 0 }));
        cell.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 80, which: 1 }));
        cell.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));

        let cells = editor.editor.querySelectorAll('td');
        expect(cells[0].style.width).toBe('80px');
        expect(cells[2].style.width).toBe('80px');
        expect(Array.from(cells).map(c => c.textContent).join('')).toBe('ABCD');
    });

    test('destroy removes the document listeners', () => {
        let editor = create();
        let spy = jest.spyOn(document, 'removeEventListener');
        editor.destroy();
        let types = spy.mock.calls.map(c => c[0]);
        expect(types).toEqual(expect.arrayContaining(['mouseup', 'mousemove', 'mousedown']));
        spy.mockRestore();
    });

    test('filter keeps the table structure and the image layout', () => {
        let d = filter('<table cellpadding="6"><tr><td colspan="2" style="width: 80px">A</td></tr></table><img src="a.png" style="display:block;margin-left:auto;margin-top:4px">', []);
        let td = d.querySelector('td');
        expect(td.getAttribute('colspan')).toBe('2');
        expect(td.style.width).toBe('80px');
        expect(d.querySelector('table').getAttribute('cellpadding')).toBe('6');
        let img = d.querySelector('img');
        expect(img.style.display).toBe('block');
        expect(img.style.marginLeft).toBe('auto');
        expect(img.style.marginTop).toBe('4px');
    });
});

describe('editor (source): interaction', () => {
    let exec;

    beforeEach(() => {
        // jsdom has no execCommand
        exec = jest.fn(() => true);
        document.execCommand = exec;
    });

    afterEach(() => {
        delete document.execCommand;
        jest.restoreAllMocks();
    });

    // A paste event with a fake clipboard
    const paste = function(target, data) {
        let e = new Event('paste', { bubbles: true, cancelable: true });
        e.clipboardData = {
            getData: function(type) {
                if (type === 'text/html') return data.html || '';
                if (type === 'text/plain') return data.text || '';
                return '';
            },
            files: data.files || [],
        };
        target.dispatchEvent(e);
        return e;
    }

    const execCalls = function(command) {
        return exec.mock.calls.filter(c => c[0].toLowerCase() === command.toLowerCase());
    }

    // A box for getBoundingClientRect (jsdom has no layout)
    const box = function(element, width, height) {
        element.getBoundingClientRect = function() {
            return { left: 0, top: 0, width: width, height: height, right: width, bottom: height };
        }
    }

    describe('paste', () => {
        test('a screenshot (a file and no rich text) is added as a file', () => {
            let editor = create();
            editor.addFile = jest.fn();
            let file = { type: 'image/png', name: 'shot.png', size: 10 };
            let e = paste(editor.editor, { files: [file] });
            expect(e.defaultPrevented).toBe(true);
            expect(editor.addFile).toHaveBeenCalledWith([file]);
            expect(execCalls('insertHtml').length).toBe(0);
        });

        test('rich text with a clipboard image goes in as HTML, the image is ignored', () => {
            let onchange = jest.fn();
            let editor = create({ onchange: onchange });
            editor.addFile = jest.fn();
            editor.addImage = jest.fn();
            paste(editor.editor, {
                html: '<p>Hello <b>world</b><script>alert(1)</script></p>',
                text: 'Hello world',
                files: [{ type: 'image/png' }],
            });
            expect(editor.addFile).not.toHaveBeenCalled();
            let calls = execCalls('insertHtml');
            expect(calls.length).toBe(1);
            expect(calls[0][2]).toContain('<b>world</b>');
            expect(calls[0][2]).not.toContain('script');
            expect(onchange).toHaveBeenCalled();
        });

        test('parseHTML false pastes the text only', () => {
            let editor = create({ parseHTML: false, value: '<div>x</div>' });
            // jsdom has no innerText: the editor is not empty
            editor.editor.innerText = 'x';
            paste(editor.editor, { html: '<b>bold</b>', text: 'plain' });
            expect(execCalls('insertHtml').length).toBe(0);
            let calls = execCalls('insertText');
            expect(calls.length).toBe(1);
            expect(calls[0][2]).toContain('plain');
            expect(calls[0][2]).not.toContain('<b>');
        });

        test('a failure never drops the paste: the text goes in', () => {
            let editor = create();
            editor.addImage = function() {
                throw new Error('broken');
            }
            paste(editor.editor, { html: '<div><img src="data:image/png;base64,AAAA"></div>', text: 'the text' });
            expect(execCalls('insertText').map(c => c[2])).toEqual(['the text']);
        });
    });

    describe('image resize', () => {
        test('a drag on the right edge writes the final size in the attributes, with the aspect', () => {
            let onchange = jest.fn();
            let editor = create({ onchange: onchange, value: '<img src="data:image/png;base64,AAAA">' });
            let img = editor.editor.querySelector('img');
            box(img, 100, 50);

            img.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 98, clientY: 25 }));
            expect(img.style.cursor).toBe('e-resize');
            img.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, clientX: 98, clientY: 25 }));
            img.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 148, clientY: 25, which: 1 }));
            // The unit is required, the browser drops a bare number
            expect(img.style.width).toBe('150px');
            img.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));

            let calls = execCalls('insertHtml');
            expect(calls.length).toBe(1);
            let result = document.createElement('div');
            result.innerHTML = calls[0][2];
            let resized = result.firstChild;
            expect(resized.getAttribute('width')).toBe('150');
            // Height from the aspect: 100x50 to 150 wide
            expect(resized.getAttribute('height')).toBe('75');
            expect(resized.hasAttribute('style')).toBe(false);
            expect(onchange).toHaveBeenCalled();
        });

        test('a click on the edge without a drag does not size the image', () => {
            // tabindex here: the old editor only showed the resize cursor with it
            let editor = create({ value: '<img src="data:image/png;base64,AAAA" tabindex="900">' });
            let img = editor.editor.querySelector('img');
            box(img, 100, 50);

            img.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 98, clientY: 25 }));
            img.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, clientX: 98, clientY: 25 }));
            img.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));

            expect(img.hasAttribute('width')).toBe(false);
            expect(img.hasAttribute('height')).toBe(false);
            expect(execCalls('insertHtml').length).toBe(0);
        });

        test('a click inside the image selects it', async () => {
            let editor = create({ value: '<div>a <img src="data:image/png;base64,AAAA"> b</div>' });
            let img = editor.editor.querySelector('img');
            box(img, 100, 50);
            img.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, clientX: 50, clientY: 25 }));
            await new Promise(r => setTimeout(r, 0));

            let range = window.getSelection().getRangeAt(0);
            expect(range.cloneContents().firstChild.tagName).toBe('IMG');
            expect(img.hasAttribute('width')).toBe(false);
        });
    });

    describe('files', () => {
        const waitFor = async function(condition) {
            for (let i = 0; i < 50 && ! condition(); i++) {
                await new Promise(r => setTimeout(r, 10));
            }
        }

        test('with acceptFiles, a pdf is an attachment', async () => {
            let editor = create({ acceptFiles: true });
            let file = new File(['%PDF-1.4'], 'invoice.pdf', { type: 'application/pdf' });
            editor.addFile([file]);
            await waitFor(() => editor.getAttachments().length);

            let list = editor.getAttachments();
            expect(list.length).toBe(1);
            expect(list[0].name).toBe('invoice.pdf');
            expect(list[0].type).toBe('application/pdf');
            expect(list[0].content.indexOf('data:application/pdf')).toBe(0);
            expect(editor.el.querySelector('.jsnippet-list-icon').textContent).toBe('picture_as_pdf');
        });

        test('with acceptFiles, any other file is an attachment too', async () => {
            let editor = create({ acceptFiles: true });
            editor.addFile([new File(['a,b'], 'data.csv', { type: 'text/csv' })]);
            await waitFor(() => editor.getAttachments().length);
            expect(editor.getAttachments().map(f => f.name)).toEqual(['data.csv']);
            expect(editor.el.querySelector('.jsnippet-list-icon').textContent).toBe('table_chart');
        });

        test('without acceptFiles, a file that is not an image is refused', () => {
            let alert = jest.spyOn(window, 'alert').mockImplementation(() => {});
            let editor = create();
            editor.addFile([new File(['%PDF'], 'invoice.pdf', { type: 'application/pdf' })]);
            expect(alert).toHaveBeenCalledWith('The extension is not allowed');
            expect(editor.getAttachments().length).toBe(0);
        });

        test('a file over maxFileSize is refused', () => {
            let alert = jest.spyOn(window, 'alert').mockImplementation(() => {});
            let editor = create({ acceptFiles: true, maxFileSize: 2 });
            editor.addFile([new File(['too big'], 'a.txt', { type: 'text/plain' })]);
            expect(alert).toHaveBeenCalledWith('The file is too big');
        });
    });

    describe('toolbar', () => {
        test('a button does not take the focus, a field of a picker does', () => {
            let editor = create({ toolbarOnTop: true });
            let toolbar = editor.el.querySelector('.jeditor-toolbar');
            let button = toolbar.querySelector('.jtoolbar-item');
            let e = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
            button.dispatchEvent(e);
            expect(e.defaultPrevented).toBe(true);

            let input = document.createElement('input');
            toolbar.appendChild(input);
            e = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
            input.dispatchEvent(e);
            expect(e.defaultPrevented).toBe(false);
        });

        test('clear formatting fires the change', () => {
            let onchange = jest.fn();
            let editor = create({ toolbarOnTop: true, onchange: onchange, value: '<p style="color:red">Hi</p>' });
            let item = Array.from(editor.el.querySelectorAll('.jtoolbar-item')).find(i => i.textContent.trim() === 'format_clear');
            item.click();
            expect(editor.getData()).toBe('<div>Hi</div>');
            expect(onchange).toHaveBeenCalled();
        });

        test('formatClearTooltip is the title of the button', () => {
            let editor = create({ toolbarOnTop: true, formatClearTooltip: 'Limpar formatação' });
            let item = Array.from(editor.el.querySelectorAll('.jtoolbar-item')).find(i => i.textContent.trim() === 'format_clear');
            expect(item.getAttribute('title')).toBe('Limpar formatação');
        });
    });

    describe('extensions', () => {
        test('add toolbar items and receive dblclick, input and beforeinput', () => {
            let onevent = jest.fn();
            let editor = create({
                extensions: {
                    star: function(el, obj) {
                        return {
                            toolbar: function(options) {
                                options.items.push({ content: 'star', onclick: function() {} });
                            },
                            onevent: function(e) {
                                onevent(e.type);
                            },
                        }
                    }
                }
            });
            expect(toolbarIcons(editor)).toContain('star');

            editor.editor.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
            editor.editor.dispatchEvent(new Event('input', { bubbles: true }));
            editor.editor.dispatchEvent(new Event('beforeinput', { bubbles: true }));
            expect(onevent.mock.calls.map(c => c[0])).toEqual(expect.arrayContaining(['dblclick', 'input', 'beforeinput']));
        });
    });

    describe('keyboard', () => {
        test('Ctrl + Shift + Space inserts a non-breaking space', () => {
            let editor = create();
            let e = new KeyboardEvent('keydown', { code: 'Space', key: ' ', shiftKey: true, ctrlKey: true, bubbles: true, cancelable: true });
            editor.editor.dispatchEvent(e);
            expect(e.defaultPrevented).toBe(true);
            expect(execCalls('insertHTML').map(c => c[2])).toEqual(['&nbsp;']);
        });

        test('Shift + Space alone is a normal space', () => {
            let editor = create();
            let e = new KeyboardEvent('keydown', { code: 'Space', key: ' ', shiftKey: true, bubbles: true, cancelable: true });
            editor.editor.dispatchEvent(e);
            expect(e.defaultPrevented).toBe(false);
            expect(exec).not.toHaveBeenCalled();
        });

        test('Backspace on a focused image removes it', () => {
            let onchange = jest.fn();
            let editor = create({ onchange: onchange, value: '<div>a<img src="data:image/png;base64,AAAA"></div>' });
            editor.editor.querySelector('img').dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true, cancelable: true }));
            expect(editor.editor.querySelector('img')).toBeNull();
            expect(onchange).toHaveBeenCalled();
        });
    });

    describe('image menu', () => {
        const open = function(editor, img) {
            let e = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 10, clientY: 10 });
            img.dispatchEvent(e);
            return e;
        }

        const slide = function(menu, name, value) {
            let input = menu.querySelector('[data-margin="' + name + '"]');
            input.value = String(value);
            input.dispatchEvent(new Event('input', { bubbles: true }));
        }

        test('margins: the horizontal one on the side of the text, the vertical one above and below', () => {
            let editor = create({ value: '<img src="data:image/png;base64,AAAA">' });
            let img = editor.editor.querySelector('img');
            open(editor, img);
            let menu = editor.el.querySelector('.jeditor-image-context');

            menu.querySelector('[data-align="left"]').click();
            slide(menu, 'horizontal', 12);
            expect(img.style.marginRight).toBe('12px');
            expect(menu.querySelector('[data-margin-value="horizontal"]').textContent).toBe('12px');

            // To the right, the margin moves to the left side
            menu.querySelector('[data-align="right"]').click();
            expect(img.getAttribute('align')).toBe('right');
            expect(img.style.marginLeft).toBe('12px');
            expect(img.style.marginRight).toBe('');

            slide(menu, 'vertical', 8);
            expect(img.style.marginTop).toBe('8px');
            expect(img.style.marginBottom).toBe('8px');

            // Inline: no align
            menu.querySelector('[data-align="none"]').click();
            expect(img.hasAttribute('align')).toBe(false);
            expect(img.style.marginTop).toBe('8px');
        });

        test('advanced: only for the images imageEditable accepts, a click hands the image over', () => {
            let onImageEdit = jest.fn();
            let editor = create({
                value: '<img src="data:image/png;base64,AAAA" alt="edit"><img src="data:image/png;base64,BBBB">',
                onImageEdit: onImageEdit,
                imageEditable: img => img.getAttribute('alt') === 'edit',
            });
            let images = editor.editor.querySelectorAll('img');
            let menu = editor.el.querySelector('.jeditor-image-context');
            let advanced = menu.querySelector('.jeditor-image-context-advanced');

            open(editor, images[1]);
            expect(advanced.style.display).toBe('none');

            open(editor, images[0]);
            expect(advanced.style.display).toBe('');
            menu.querySelector('[data-action="advanced"]').click();
            expect(onImageEdit).toHaveBeenCalledWith(images[0]);
            expect(menu.style.display).toBe('none');
        });

        test('no menu in a read-only editor', () => {
            let editor = create({ editable: false, value: '<img src="data:image/png;base64,AAAA">' });
            let e = open(editor, editor.editor.querySelector('img'));
            expect(e.defaultPrevented).toBe(false);
            expect(editor.el.querySelector('.jeditor-image-context').style.display).toBe('none');
        });
    });
});
