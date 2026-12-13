import Helpers from '../utils/helpers';
import Toolbar from './toolbar';
import Color from './color';
import Ajax from './ajax';
import filter from '../utils/filter';

function Editor() {
    var Component = (function(el, options) {
        // New instance
        var obj = { type:'editor' };
        obj.options = {};

        // Default configuration
        var defaults = {
            // Load data from a remove location
            url: null,
            // Initial HTML content
            value: '',
            // Initial snippet
            snippet: null,
            // Add toolbar
            toolbar: true,
            toolbarOnTop: false,
            // With toolbarOnTop, keep the short set of the bottom toolbar: no
            // font, size, alignment or colour selects, no photo, file or table
            toolbarCompact: false,
            // Default toolbar items to leave out, by their icon name (font_family
            // for the font select, the only item without an icon)
            toolbarOmit: null,
            // Title of the clear formatting button
            formatClearTooltip: null,
            // Website parser is to read websites and images from cross domain
            remoteParser: null,
            // Placeholder
            placeholder: null,
            // Parse URL
            filterPaste: true,
            // Paste the HTML of the clipboard. False pastes the text only
            parseHTML: true,
            // Accept drop files
            dropZone: true,
            dropAsSnippet: false,
            acceptImages: true,
            acceptFiles: false,
            maxFileSize: 5000000,
            allowImageResize: true,
            // False renders a read-only editor, see setEditable
            editable: true,
            // Style
            maxHeight: null,
            height: null,
            focus: false,
            // Events
            onclick: null,
            onfocus: null,
            onblur: null,
            onload: null,
            onkeyup: null,
            onkeydown: null,
            onchange: null,
            // Advanced button of the image menu: shown when imageEditable(img)
            // is true, a click hands the image to onImageEdit(img)
            onImageEdit: null,
            imageEditable: null,
            extensions: null,
            type: null,
        };

        // Loop through our object
        for (var property in defaults) {
            if (options && options.hasOwnProperty(property)) {
                obj.options[property] = options[property];
            } else {
                obj.options[property] = defaults[property];
            }
        }

        // Private controllers
        var editorTimer = null;
        var editorAction = null;
        var files = [];
        // Files that are not images (acceptFiles): a list below the content
        var attachments = [];

        // Keep the reference for the container
        obj.el = el;

        if (typeof(obj.options.onclick) == 'function') {
            el.onclick = function(e) {
                obj.options.onclick(el, obj, e);
            }
        }

        // Prepare container
        el.classList.add('jeditor-container');

        // Snippet
        var snippet = document.createElement('div');
        snippet.className = 'jsnippet';
        snippet.setAttribute('contenteditable', false);

        // Attachments
        var attachmentsContainer = document.createElement('div');
        attachmentsContainer.className = 'jsnippet-container';

        // Toolbar
        var toolbar = document.createElement('div');
        toolbar.className = 'jeditor-toolbar';

        obj.editor = document.createElement('div');
        obj.editor.setAttribute('contenteditable', obj.options.editable === false ? 'false' : 'true');
        obj.editor.setAttribute('spellcheck', false);
        obj.editor.classList.add('jeditor');
        if (obj.options.editable === false) {
            el.classList.add('jeditor-readonly');
        }

        // Placeholder
        if (obj.options.placeholder) {
            obj.editor.setAttribute('data-placeholder', obj.options.placeholder);
        }

        // Max height
        if (obj.options.maxHeight || obj.options.height) {
            obj.editor.style.overflowY = 'auto';

            if (obj.options.maxHeight) {
                obj.editor.style.maxHeight = obj.options.maxHeight;
            }
            if (obj.options.height) {
                obj.editor.style.height = obj.options.height;
            }
        }

        /**
         * Images loaded with the content (value, url, setData) have no tabindex:
         * without it they can not be focused, deleted or resized
         */
        var enableImageInteraction = function() {
            var imgs = obj.editor.querySelectorAll('img');
            for (var i = 0; i < imgs.length; i++) {
                if (! imgs[i].getAttribute('tabindex')) {
                    imgs[i].setAttribute('tabindex', '900');
                }
            }
        }

        // Set editor initial value
        if (obj.options.url) {
            Ajax({
                url: obj.options.url,
                dataType: 'html',
                success: function(result) {
                    obj.editor.innerHTML = result;
                    enableImageInteraction();

                    Component.setCursor(obj.editor, obj.options.focus == 'initial' ? true : false);
                }
            })
        } else {
            if (obj.options.value) {
                obj.editor.innerHTML = obj.options.value;
            } else {
                // Create from existing elements
                for (var i = 0; i < el.children.length; i++) {
                    obj.editor.appendChild(el.children[i]);
                }
            }
        }

        // Make sure element is empty
        el.innerHTML = '';

        /**
         * Onchange event controllers
         */
        var change = function(e) {
            if (typeof(obj.options.onchange) == 'function') {
                obj.options.onchange(el, obj, e);
            }

            // Update value
            obj.options.value = obj.getData();

            // Lemonade JS
            if (el.value != obj.options.value) {
                el.value = obj.options.value;
                if (typeof(el.oninput) == 'function') {
                    el.oninput({
                        type: 'input',
                        target: el,
                        value: el.value
                    });
                }
            }
        }

        // Extensions that change the content call it to fire the change events
        obj.change = change;

        /**
         * Extract images from a HTML string
         */
        var extractImageFromHtml = function(html) {
            let img = [];
            // Create temp element
            var div = document.createElement('div');
            filter(html, img);
            if (img.length) {
                for (var i = 0; i < img.length; i++) {
                    obj.addImage(img[i]);
                }
            }
        }

        /**
         * Insert node at caret
         */
        var insertNodeAtCaret = function(newNode) {
            var sel, range;

            if (window.getSelection) {
                sel = window.getSelection();
                if (sel.rangeCount) {
                    range = sel.getRangeAt(0);
                    var selectedText = range.toString();
                    range.deleteContents();
                    range.insertNode(newNode);
                    // move the cursor after element
                    range.setStartAfter(newNode);
                    range.setEndAfter(newNode);
                    sel.removeAllRanges();
                    sel.addRange(range);
                }
            }
        }

        var updateTotalImages = function() {
            var o = null;
            if (o = snippet.children[0]) {
                // Make sure is a grid
                if (! o.classList.contains('jslider-grid')) {
                    o.classList.add('jslider-grid');
                }
                // Quantify of images
                var number = o.children.length;
                // Set the configuration of the grid
                o.setAttribute('data-number', number > 4 ? 4 : number);
                // Total of images inside the grid
                if (number > 4) {
                    o.setAttribute('data-total', number - 4);
                } else {
                    o.removeAttribute('data-total');
                }
            }
        }

        /**
         * Append image to the snippet
         */
        var appendImage = function(image) {
            if (! snippet.innerHTML) {
                obj.appendSnippet({});
            }
            snippet.children[0].appendChild(image);
            updateTotalImages();
        }

        /**
         * Append snippet
         * @Param object data
         */
        obj.appendSnippet = function(data) {
            // Reset snippet
            snippet.innerHTML = '';

            // Attributes
            var a = [ 'image', 'title', 'description', 'host', 'url' ];

            for (var i = 0; i < a.length; i++) {
                var div = document.createElement('div');
                div.className = 'jsnippet-' + a[i];
                div.setAttribute('data-k', a[i]);
                snippet.appendChild(div);
                if (data[a[i]]) {
                    if (a[i] == 'image') {
                        if (! Array.isArray(data.image)) {
                            data.image = [ data.image ];
                        }
                        for (var j = 0; j < data.image.length; j++) {
                            var img = document.createElement('img');
                            img.src = data.image[j];
                            div.appendChild(img);
                        }
                    } else {
                        div.innerHTML = data[a[i]];
                    }
                }
            }

            obj.editor.appendChild(document.createElement('br'));
            obj.editor.appendChild(snippet);
        }

        // Material icon of an attachment
        var getFileIcon = function(name, type) {
            var ext = name ? name.split('.').pop().toLowerCase() : '';
            type = type || '';
            if (type.indexOf('pdf') !== -1 || ext === 'pdf') return 'picture_as_pdf';
            if (type.indexOf('image') !== -1 || ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg'].indexOf(ext) !== -1) return 'image';
            if (type.indexOf('word') !== -1 || ['doc', 'docx'].indexOf(ext) !== -1) return 'description';
            if (type.indexOf('sheet') !== -1 || type.indexOf('excel') !== -1 || ['xls', 'xlsx', 'csv'].indexOf(ext) !== -1) return 'table_chart';
            if (type.indexOf('presentation') !== -1 || ['ppt', 'pptx'].indexOf(ext) !== -1) return 'slideshow';
            if (['zip', 'rar', '7z'].indexOf(ext) !== -1) return 'folder_zip';
            if (ext === 'txt') return 'text_snippet';
            return 'attach_file';
        }

        var formatFileSize = function(bytes) {
            if (! bytes) return '';
            if (bytes < 1024) return bytes + ' B';
            if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
            return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
        }

        /**
         * One line of the attachment list: icon, name, size, open (when there is
         * an url) and remove. A click downloads it
         */
        var appendAttachmentItem = function(file) {
            var item = document.createElement('div');
            item.className = 'jsnippet-list-item';

            var icon = document.createElement('div');
            icon.className = 'jsnippet-list-icon';
            icon.innerHTML = '<span class="material-icons"></span>';
            icon.firstChild.textContent = getFileIcon(file.name, file.type);
            item.appendChild(icon);

            var info = document.createElement('div');
            info.className = 'jsnippet-list-info';
            var name = document.createElement('div');
            name.className = 'jsnippet-list-name';
            name.textContent = file.name || 'Untitled';
            info.appendChild(name);
            if (file.size) {
                var size = document.createElement('div');
                size.className = 'jsnippet-list-size';
                size.textContent = formatFileSize(file.size);
                info.appendChild(size);
            }
            item.appendChild(info);

            if (file.url) {
                var open = document.createElement('a');
                open.className = 'jsnippet-list-open';
                open.href = file.url;
                open.target = '_blank';
                open.rel = 'noopener noreferrer';
                open.title = 'Open in new tab';
                open.innerHTML = '<span class="material-icons">open_in_new</span>';
                open.onclick = function(e) {
                    e.stopPropagation();
                }
                item.appendChild(open);
            }

            var remove = document.createElement('div');
            remove.className = 'jsnippet-list-remove';
            remove.innerHTML = '<span class="material-icons">close</span>';
            remove.onclick = function(e) {
                e.stopPropagation();
                item.remove();
                var index = attachments.indexOf(file);
                if (index > -1) {
                    attachments.splice(index, 1);
                }
                change();
            }
            item.appendChild(remove);

            item.onclick = function() {
                if (file.url) {
                    window.open(file.url, '_blank');
                } else if (file.content) {
                    var link = document.createElement('a');
                    link.href = file.content;
                    link.download = file.name || 'download';
                    document.body.appendChild(link);
                    link.click();
                    link.remove();
                }
            }

            attachmentsContainer.appendChild(item);
        }

        /**
         * Add a file read by a FileReader (result, name, size, type) to the
         * attachment list
         */
        var addAttachment = function(data) {
            if (! data || ! data.result || data.result.substr(0,4) != 'data') {
                console.error('Invalid source');
                return;
            }

            var file = {
                name: data.name,
                content: data.result,
                date: data.date,
                size: data.size,
                type: data.result.split(';')[0].split(':')[1] || '',
            }
            attachments.push(file);
            appendAttachmentItem(file);
            change();
        }

        /**
         * Set editor value
         */
        obj.setData = function(o) {
            if (typeof(o) == 'object') {
                obj.editor.innerHTML = o.content;
            } else {
                obj.editor.innerHTML = o;
            }

            enableImageInteraction();

            if (obj.htmlTextarea) {
                obj.htmlTextarea.value = obj.editor.innerHTML;
            }

            if (obj.options.focus) {
                Component.setCursor(obj.editor, true);
            }

            // Reset files container
            files = [];
        }

        /**
         * Read-only on and off at runtime: the content and the toolbar
         */
        obj.setEditable = function(editable) {
            obj.editor.setAttribute('contenteditable', editable ? 'true' : 'false');
            el.classList.toggle('jeditor-readonly', ! editable);
        }

        obj.getFiles = function() {
            var f = obj.editor.querySelectorAll('.jfile');
            var d = [];
            for (var i = 0; i < f.length; i++) {
                if (files[f[i].src]) {
                    d.push(files[f[i].src]);
                }
            }
            return d;
        }

        /**
         * The attachment list: { name, content (data url) or url, size, type }
         */
        obj.getAttachments = function() {
            return attachments;
        }

        /**
         * Replace the attachment list, for example with the files of a saved
         * document: { name, content (data url) or url, size, type }
         */
        obj.loadFiles = function(list) {
            attachmentsContainer.innerHTML = '';
            attachments = [];
            if (Array.isArray(list)) {
                for (var i = 0; i < list.length; i++) {
                    attachments.push(list[i]);
                    appendAttachmentItem(list[i]);
                }
            }
        }

        obj.getText = function() {
            return obj.editor.innerText;
        }

        /**
         * Get editor data
         */
        obj.getData = function(json) {
            // The HTML source view holds the latest content
            if (obj.isHtmlMode) {
                obj.editor.innerHTML = filter(obj.htmlTextarea.value, []).innerHTML;
            }

            if (! json) {
                var data = obj.editor.innerHTML;
            } else {
                var data = {
                    content : '',
                }

                // Get snippet
                if (snippet.innerHTML) {
                    var index = 0;
                    data.snippet = {};
                    for (var i = 0; i < snippet.children.length; i++) {
                        // Get key from element
                        var key = snippet.children[i].getAttribute('data-k');
                        if (key) {
                            if (key == 'image') {
                                if (! data.snippet.image) {
                                    data.snippet.image = [];
                                }
                                // Get all images
                                for (var j = 0; j < snippet.children[i].children.length; j++) {
                                    data.snippet.image.push(snippet.children[i].children[j].getAttribute('src'))
                                }
                            } else {
                                data.snippet[key] = snippet.children[i].innerHTML;
                            }
                        }
                    }
                }

                // Get files
                var f = Object.keys(files);
                if (f.length) {
                    data.files = [];
                    for (var i = 0; i < f.length; i++) {
                        data.files.push(files[f[i]]);
                    }
                }

                // Get attachments
                if (attachments.length) {
                    data.attachments = attachments;
                }

                // Get content
                var d = document.createElement('div');
                d.innerHTML = obj.editor.innerHTML;
                var s = d.querySelector('.jsnippet');
                if (s) {
                    s.remove();
                }

                var text = d.innerHTML;
                text = text.replace(/<br>/g, "\n");
                text = text.replace(/<\/div>/g, "<\/div>\n");
                text = text.replace(/<(?:.|\n)*?>/gm, "");
                data.content = text.trim();

                // Process extensions
                processExtensions('getData', data);
            }

            return data;
        }

        // Reset
        obj.reset = function() {
            obj.editor.innerHTML = '';
            snippet.innerHTML = '';
            attachmentsContainer.innerHTML = '';
            files = [];
            attachments = [];
            // Back to the rich text view
            if (obj.isHtmlMode) {
                obj.htmlTextarea.value = '';
                obj.htmlTextarea.style.display = 'none';
                obj.editor.style.display = '';
                obj.isHtmlMode = false;
            }
        }

        // A pdf is an attachment
        obj.addPdf = function(data) {
            addAttachment(data);
        }

        obj.addImage = function(src, asSnippet) {
            if (! obj.options.acceptImages) {
                return;
            }

            if (! src) {
                src = '';
            }

            if (src.substr(0,4) != 'data' && ! obj.options.remoteParser) {
                console.error('remoteParser not defined in your initialization');
            } else {
                // This is to process cross domain images
                if (src.substr(0,4) == 'data') {
                    var extension = src.split(';')
                    extension = extension[0].split('/');
                    extension = extension[1];
                } else {
                    var extension = src.substr(src.lastIndexOf('.') + 1);
                    // Work for cross browsers
                    src = obj.options.remoteParser + src;
                }

                var img = new Image();

                img.onload = function onload() {
                    var canvas = document.createElement('canvas');
                    canvas.width = img.width;
                    canvas.height = img.height;

                    var ctx = canvas.getContext('2d');
                    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

                    canvas.toBlob(function(blob) {
                        var newImage = document.createElement('img');
                        newImage.src = window.URL.createObjectURL(blob);
                        newImage.classList.add('jfile');
                        newImage.setAttribute('tabindex', '900');
                        newImage.setAttribute('width', img.width);
                        newImage.setAttribute('height', img.height);
                        files[newImage.src] = {
                            file: newImage.src,
                            extension: extension,
                            content: canvas.toDataURL(),
                        }

                        if (obj.options.dropAsSnippet || asSnippet) {
                            appendImage(newImage);
                            // Just to understand the attachment is part of a snippet
                            files[newImage.src].snippet = true;
                        } else {
                            //insertNodeAtCaret(newImage);
                            document.execCommand('insertHtml', false, newImage.outerHTML);
                        }

                        change();
                    });
                };

                img.src = src;
            }
        }

        obj.addFile = function(files) {
            var reader = [];

            for (var i = 0; i < files.length; i++) {
                if (files[i].size > obj.options.maxFileSize) {
                    alert('The file is too big');
                } else {
                    // Images go in the content, any other file is an attachment
                    var type = files[i].type.split('/')[0] == 'image' ? 1 : (obj.options.acceptFiles == true ? 2 : 0);

                    if (type) {
                        // Create file
                        reader[i] = new FileReader();
                        reader[i].index = i;
                        reader[i].type = type;
                        reader[i].name = files[i].name;
                        reader[i].date = files[i].lastModified;
                        reader[i].size = files[i].size;
                        reader[i].addEventListener("load", function (data) {
                            // Get result
                            if (data.target.type == 2) {
                                addAttachment(data.target);
                            } else {
                                obj.addImage(data.target.result);
                            }
                        }, false);

                        reader[i].readAsDataURL(files[i])
                    } else {
                        alert('The extension is not allowed');
                    }
                }
            }
        }

        // Destroy
        obj.destroy = function() {
            document.removeEventListener('mouseup', editorMouseUp);
            document.removeEventListener('mousemove', editorMouseMove);
            document.removeEventListener('mousedown', documentMouseDown);
            obj.editor.removeEventListener('mousedown', editorMouseDown);
            obj.editor.removeEventListener('dblclick', editorDblClick);
            obj.editor.removeEventListener('keyup', editorKeyUp);
            obj.editor.removeEventListener('keydown', editorKeyDown);
            obj.editor.removeEventListener('input', editorInput);
            obj.editor.removeEventListener('beforeinput', editorInput);
            obj.editor.removeEventListener('dragstart', editorDragStart);
            obj.editor.removeEventListener('dragenter', editorDragEnter);
            obj.editor.removeEventListener('dragover', editorDragOver);
            obj.editor.removeEventListener('drop', editorDrop);
            obj.editor.removeEventListener('paste', editorPaste);
            obj.editor.removeEventListener('blur', editorBlur);
            obj.editor.removeEventListener('focus', editorFocus);
            obj.editor.removeEventListener('contextmenu', editorContextMenu);
            obj.editor.removeEventListener('scroll', hideImageContext);

            el.editor = null;
            el.classList.remove('jeditor-container');
            el.classList.remove('jeditor-readonly');

            toolbar.remove();
            snippet.remove();
            attachmentsContainer.remove();
            obj.htmlTextarea.remove();
            imageContextMenu.remove();
            obj.editor.remove();
        }

        obj.upload = function() {
            Helpers.click(obj.file);
        }

        var select = function(e) {
            var s = window.getSelection()
            var r = document.createRange();
            r.selectNode(e);
            s.addRange(r)
        }

        var editorPaste = function(e) {
            if (obj.options.filterPaste !== true) {
                return;
            }

            var cd = (e.originalEvent || e).clipboardData || window.clipboardData;
            if (! cd) {
                return;
            }

            // window.clipboardData (IE) only knows Text
            var html = '';
            try {
                html = cd.getData('text/html') || '';
            } catch (err) {
                html = '';
            }
            var text = cd.getData('text/plain') || cd.getData('Text') || '';
            var file = cd.files;

            e.preventDefault();

            // Text only
            if (obj.options.parseHTML === false) {
                html = '';
            }

            try {
                // A file with no rich text, such as a screenshot. With rich text
                // (a selection copied from Word or a page) the clipboard image is
                // a picture of the whole selection, not one of its images
                if (file && file.length) {
                    var htmlText = '';
                    if (html) {
                        var probe = document.createElement('div');
                        probe.innerHTML = html;
                        htmlText = (probe.textContent || '').trim();
                    }
                    if (! htmlText) {
                        obj.addFile(file);
                        return;
                    }
                }

                if (! html) {
                    html = text.split('\r\n');
                    if (! e.target.innerText) {
                        html.map(function(v) {
                            var d = document.createElement('div');
                            d.innerText = v;
                            obj.editor.appendChild(d);
                        });
                    } else {
                        html = html.map(function(v) {
                            return '<div>' + v + '</div>';
                        });
                        document.execCommand('insertText', false, html.join(''));
                    }
                } else {
                    let img = [];
                    var d = filter(html, img);
                    if (img.length) {
                        for (var i = 0; i < img.length; i++) {
                            obj.addImage(img[i]);
                        }
                    }
                    // Paste to the editor
                    document.execCommand('insertHtml', false, d.innerHTML);
                }
            } catch (err) {
                // A failure never drops the paste: the text goes in
                document.execCommand('insertText', false, text);
            }

            change();
        }

        var editorDragStart = function(e) {
            if (editorAction && editorAction.e) {
                e.preventDefault();
            }
        }

        var editorDragEnter = function(e) {
            if (editorAction || obj.options.dropZone == false) {
                // Do nothing
            } else {
                el.classList.add('jeditor-dragging');
                e.preventDefault();
            }
        }

        var editorDragOver = function(e) {
            if (editorAction || obj.options.dropZone == false) {
                // Do nothing
            } else {
                if (editorTimer) {
                    clearTimeout(editorTimer);
                }

                editorTimer = setTimeout(function() {
                    el.classList.remove('jeditor-dragging');
                }, 100);
                e.preventDefault();
            }
        }

        var editorDrop = function(e) {
            if (editorAction || obj.options.dropZone === false) {
                // Do nothing
            } else {
                // Position caret on the drop
                let range = null;
                if (document.caretRangeFromPoint) {
                    range=document.caretRangeFromPoint(e.clientX, e.clientY);
                } else if (e.rangeParent) {
                    range=document.createRange();
                    range.setStart(e.rangeParent,e.rangeOffset);
                }
                let sel = window.getSelection();
                sel.removeAllRanges();
                sel.addRange(range);
                sel.anchorNode.parentNode.focus();

                let html = (e.originalEvent || e).dataTransfer.getData('text/html');
                let text = (e.originalEvent || e).dataTransfer.getData('text/plain');
                let file = (e.originalEvent || e).dataTransfer.files;

                if (file.length) {
                    obj.addFile(file);
                } else if (text) {
                    extractImageFromHtml(html);
                }

                el.classList.remove('jeditor-dragging');
                e.preventDefault();
            }
        }

        var editorBlur = function(e) {
            // Process extensions
            processExtensions('onevent', e);
            // Apply changes
            change(e);
            // Blur
            if (typeof(obj.options.onblur) == 'function') {
                obj.options.onblur(el, obj, e);
            }
        }

        var editorFocus = function(e) {
            // Focus
            if (typeof(obj.options.onfocus) == 'function') {
                obj.options.onfocus(el, obj, e);
            }
        }

        var editorKeyUp = function(e) {
            // Process extensions
            processExtensions('onevent', e);

            if (! obj.editor.innerHTML) {
                obj.editor.innerHTML = '<div><br></div>';
            }
            if (typeof(obj.options.onkeyup) == 'function') {
                obj.options.onkeyup(el, obj, e);
            }
        }

        var editorKeyDown = function(e) {
            // Process extensions
            processExtensions('onevent', e);

            // Delete or Backspace on a focused image removes it: the target of
            // the key is the image, so the browser does not delete it
            if ((e.key == 'Delete' || e.key == 'Backspace') && e.target.tagName == 'IMG') {
                var parent = e.target.parentNode;
                e.target.remove();
                if (parent && parent.classList.contains('jsnippet-image')) {
                    updateTotalImages();
                }
                e.preventDefault();
                change(e);
            }

            // Ctrl or Cmd + Shift + Space: non-breaking space
            if (! e.defaultPrevented && ! e.isComposing && e.target.tagName != 'IMG' &&
                e.code == 'Space' && e.shiftKey && (e.ctrlKey || e.metaKey) && ! e.altKey) {
                e.preventDefault();
                document.execCommand('insertHTML', false, '&nbsp;');
                change(e);
            }

            if (typeof(obj.options.onkeydown) == 'function') {
                obj.options.onkeydown(el, obj, e);
            }
        }

        // Input, beforeinput and dblclick only go to the extensions
        var editorInput = function(e) {
            processExtensions('onevent', e);
        }

        var editorDblClick = function(e) {
            processExtensions('onevent', e);
        }

        var editorMouseUp = function(e) {
            // Process extensions: the listener is on the document
            if (obj.editor.contains(e.target)) {
                processExtensions('onevent', e);
            }

            if (editorAction && editorAction.e) {
                editorAction.e.classList.remove('resizing');

                if (editorAction.e.changed == true && editorAction.e.tagName == 'IMG') {
                    var img = editorAction.e;
                    // The drag sized the image with styles: the final size goes in
                    // the width and height attributes, the dimension the drag did
                    // not touch keeps the aspect of the image
                    var sw = parseFloat(img.style.width) || 0;
                    var sh = parseFloat(img.style.height) || 0;
                    var ratio = editorAction.w > 0 ? editorAction.h / editorAction.w : 1;
                    var w = sw || (sh ? sh / ratio : editorAction.w);
                    var h = sh || (sw ? sw * ratio : editorAction.h);
                    var image = img.cloneNode();
                    image.style.removeProperty('width');
                    image.style.removeProperty('height');
                    image.style.removeProperty('cursor');
                    if (! (image.getAttribute('style') || '').trim()) {
                        image.removeAttribute('style');
                    }
                    image.setAttribute('width', Math.max(1, Math.round(w)));
                    image.setAttribute('height', Math.max(1, Math.round(h)));
                    img.style.removeProperty('width');
                    img.style.removeProperty('height');
                    select(img);
                    document.execCommand('insertHtml', false, image.outerHTML);
                    change();
                }

                // Column resize
                if (editorAction.table) {
                    editorAction.table.classList.remove('resizing');
                    if (editorAction.changed) {
                        change();
                    }
                }
            }

            editorAction = false;
        }

        var editorMouseDown = function(e) {
            // Process extensions
            processExtensions('onevent', e);

            var close = function(snippet) {
                var rect = snippet.getBoundingClientRect();
                if (rect.width - (e.clientX - rect.left) < 40 && e.clientY - rect.top < 40) {
                    snippet.innerHTML = '';
                    snippet.remove();
                }
            }

            var clearSelection = function() {
                var s = window.getSelection();
                if (s.rangeCount) {
                    for (var i = 0; i < s.rangeCount; i++) {
                        s.removeRange(s.getRangeAt(i));
                    }
                }
            }

            if (e.target.tagName == 'IMG') {
                // A resize cursor: the pointer is on an edge. The size is only
                // written on mouseup, when the drag changed it
                if (e.target.style.cursor) {
                    var rect = e.target.getBoundingClientRect();
                    editorAction = {
                        e: e.target,
                        x: e.clientX,
                        y: e.clientY,
                        w: rect.width,
                        h: rect.height,
                        d: e.target.style.cursor,
                    }

                    clearSelection();

                    e.target.classList.add('resizing');
                } else {
                    editorAction = true;
                    // Select the image, after the browser handles the mousedown,
                    // for the toolbar to act on it (alignment, for example)
                    var target = e.target;
                    setTimeout(function() {
                        var s = window.getSelection();
                        var r = document.createRange();
                        r.selectNode(target);
                        s.removeAllRanges();
                        s.addRange(r);
                    }, 0);
                }
            } else if ((e.target.tagName == 'TD' || e.target.tagName == 'TH') && e.target.style.cursor == 'col-resize') {
                // Column resize
                var rect = e.target.getBoundingClientRect();
                var table = e.target.closest('table');

                editorAction = {
                    e: e.target,
                    table: table,
                    colIndex: e.target.cellIndex,
                    x: e.clientX,
                    y: e.clientY,
                    w: rect.width,
                    d: 'col-resize',
                }

                table.classList.add('resizing');
                clearSelection();
                e.preventDefault();
            } else {
                if (e.target.classList.contains('jsnippet')) {
                    close(e.target);
                } else if (e.target.parentNode.classList.contains('jsnippet')) {
                    close(e.target.parentNode);
                }

                editorAction = true;
            }
        }

        var editorMouseMove = function(e) {
            if (e.target.tagName == 'IMG' && ! e.target.parentNode.classList.contains('jsnippet-image') && obj.options.allowImageResize == true) {
                if (e.target.getAttribute('tabindex')) {
                    var rect = e.target.getBoundingClientRect();
                    if (e.clientY - rect.top < 5) {
                        if (rect.width - (e.clientX - rect.left) < 5) {
                            e.target.style.cursor = 'ne-resize';
                        } else if (e.clientX - rect.left < 5) {
                            e.target.style.cursor = 'nw-resize';
                        } else {
                            e.target.style.cursor = 'n-resize';
                        }
                    } else if (rect.height - (e.clientY - rect.top) < 5) {
                        if (rect.width - (e.clientX - rect.left) < 5) {
                            e.target.style.cursor = 'se-resize';
                        } else if (e.clientX - rect.left < 5) {
                            e.target.style.cursor = 'sw-resize';
                        } else {
                            e.target.style.cursor = 's-resize';
                        }
                    } else if (rect.width - (e.clientX - rect.left) < 5) {
                        e.target.style.cursor = 'e-resize';
                    } else if (e.clientX - rect.left < 5) {
                        e.target.style.cursor = 'w-resize';
                    } else {
                        e.target.style.cursor = '';
                    }
                }
            }

            // The right edge of a cell resizes its column
            if ((e.target.tagName == 'TD' || e.target.tagName == 'TH') && obj.editor.contains(e.target)) {
                var rect = e.target.getBoundingClientRect();
                e.target.style.cursor = rect.right - e.clientX < 5 ? 'col-resize' : '';
            }

            // Move
            if (e.which == 1 && editorAction && editorAction.d) {
                // Sizes need the unit: the browser drops a number without it
                if (editorAction.d == 'e-resize' || editorAction.d == 'ne-resize' ||  editorAction.d == 'se-resize') {
                    editorAction.e.style.width = (editorAction.w + (e.clientX - editorAction.x)) + 'px';

                    if (e.shiftKey) {
                        var newHeight = (e.clientX - editorAction.x) * (editorAction.h / editorAction.w);
                        editorAction.e.style.height = (editorAction.h + newHeight) + 'px';
                    } else {
                        var newHeight =  null;
                    }
                }

                if (! newHeight) {
                    if (editorAction.d == 's-resize' || editorAction.d == 'se-resize' || editorAction.d == 'sw-resize') {
                        if (! e.shiftKey) {
                            editorAction.e.style.height = (editorAction.h + (e.clientY - editorAction.y)) + 'px';
                        }
                    }
                }

                if (editorAction.d == 'col-resize') {
                    // Every cell of the column
                    var width = Math.max(40, editorAction.w + (e.clientX - editorAction.x)) + 'px';
                    var rows = editorAction.table.rows;
                    for (var i = 0; i < rows.length; i++) {
                        if (rows[i].cells[editorAction.colIndex]) {
                            rows[i].cells[editorAction.colIndex].style.width = width;
                        }
                    }
                    editorAction.changed = true;
                } else {
                    // Only an image: marking the cell would send it down the image
                    // path on mouseup, which replaces the cell with an empty copy
                    editorAction.e.changed = true;
                }
            }
        }

        var processExtensions = function(method, data) {
            if (obj.options.extensions) {
                var ext = Object.keys(obj.options.extensions);
                if (ext.length) {
                    for (var i = 0; i < ext.length; i++)
                        if (obj.options.extensions[ext[i]] && typeof(obj.options.extensions[ext[i]][method]) == 'function') {
                            obj.options.extensions[ext[i]][method].call(obj, data);
                        }
                }
            }
        }

        var loadExtensions = function() {
            if (obj.options.extensions) {
                var ext = Object.keys(obj.options.extensions);
                if (ext.length) {
                    for (var i = 0; i < ext.length; i++) {
                        if (obj.options.extensions[ext[i]] && typeof (obj.options.extensions[ext[i]]) == 'function') {
                            obj.options.extensions[ext[i]] = obj.options.extensions[ext[i]](el, obj);
                        }
                    }
                }
            }
        }

        /**
         * Image menu, on the right click of an image: position, size and margins
         */
        var imageContextMenu = document.createElement('div');
        imageContextMenu.className = 'jeditor-image-context';
        imageContextMenu.style.display = 'none';
        imageContextMenu.innerHTML =
            '<div class="jeditor-image-context-section">' +
                '<label>Position</label>' +
                '<div class="jeditor-image-context-row">' +
                    '<button data-align="left" title="Float left"><span class="material-icons">format_align_left</span></button>' +
                    '<button data-align="center" title="Center"><span class="material-icons">format_align_center</span></button>' +
                    '<button data-align="right" title="Float right"><span class="material-icons">format_align_right</span></button>' +
                    '<button data-align="none" title="Inline"><span class="material-icons">format_align_justify</span></button>' +
                '</div>' +
            '</div>' +
            '<div class="jeditor-image-context-section">' +
                '<label>Size</label>' +
                '<div class="jeditor-image-context-row jeditor-image-size-row">' +
                    '<input type="number" min="0" step="1" data-size="width" title="Width (px)" />' +
                    '<span>×</span>' +
                    '<input type="number" min="0" step="1" data-size="height" title="Height (px)" />' +
                    '<span>px</span>' +
                '</div>' +
            '</div>' +
            '<div class="jeditor-image-context-section">' +
                '<label>Horizontal margin</label>' +
                '<div class="jeditor-image-context-row">' +
                    '<input type="range" min="0" max="40" value="0" data-margin="horizontal" />' +
                    '<span data-margin-value="horizontal">0px</span>' +
                '</div>' +
            '</div>' +
            '<div class="jeditor-image-context-section">' +
                '<label>Vertical margin</label>' +
                '<div class="jeditor-image-context-row">' +
                    '<input type="range" min="0" max="40" value="0" data-margin="vertical" />' +
                    '<span data-margin-value="vertical">0px</span>' +
                '</div>' +
            '</div>' +
            '<div class="jeditor-image-context-section jeditor-image-context-advanced" style="display:none">' +
                '<button data-action="advanced" title="Advanced image options">' +
                    '<span class="material-icons">tune</span><span>Advanced</span>' +
                '</button>' +
            '</div>';

        var selectedImage = null;

        var hideImageContext = function() {
            imageContextMenu.style.display = 'none';
            selectedImage = null;
        }

        var updateImageContext = function() {
            var align = selectedImage.getAttribute('align') || 'none';
            var buttons = imageContextMenu.querySelectorAll('[data-align]');
            for (var i = 0; i < buttons.length; i++) {
                buttons[i].classList.toggle('active', buttons[i].getAttribute('data-align') === align);
            }

            // Margins: the horizontal one is on the side of the text
            var h = imageContextMenu.querySelector('[data-margin="horizontal"]');
            var v = imageContextMenu.querySelector('[data-margin="vertical"]');
            if (align === 'left') {
                h.value = parseInt(selectedImage.style.marginRight) || 0;
            } else if (align === 'right') {
                h.value = parseInt(selectedImage.style.marginLeft) || 0;
            } else {
                h.value = 0;
            }
            v.value = parseInt(selectedImage.style.marginTop) || 0;
            imageContextMenu.querySelector('[data-margin-value="horizontal"]').textContent = h.value + 'px';
            imageContextMenu.querySelector('[data-margin-value="vertical"]').textContent = v.value + 'px';

            // Size
            var rect = selectedImage.getBoundingClientRect();
            imageContextMenu.querySelector('[data-size="width"]').value = Math.round(rect.width) || '';
            imageContextMenu.querySelector('[data-size="height"]').value = Math.round(rect.height) || '';

            // Advanced
            var editable = typeof(obj.options.onImageEdit) === 'function' &&
                typeof(obj.options.imageEditable) === 'function' &&
                obj.options.imageEditable(selectedImage);
            imageContextMenu.querySelector('.jeditor-image-context-advanced').style.display = editable ? '' : 'none';
        }

        // The menu does not take the focus or close itself
        imageContextMenu.addEventListener('mousedown', function(e) {
            e.stopPropagation();
        });

        imageContextMenu.addEventListener('click', function(e) {
            if (! selectedImage) {
                return;
            }

            if (e.target.closest('[data-action="advanced"]')) {
                var img = selectedImage;
                hideImageContext();
                obj.options.onImageEdit(img);
                return;
            }

            var button = e.target.closest('[data-align]');
            if (button) {
                var align = button.getAttribute('data-align');
                var vMargin = parseInt(selectedImage.style.marginTop) || 0;
                var hMargin = parseInt(imageContextMenu.querySelector('[data-margin="horizontal"]').value) || 0;

                selectedImage.style.removeProperty('margin-left');
                selectedImage.style.removeProperty('margin-right');
                selectedImage.style.removeProperty('display');

                if (align === 'none') {
                    selectedImage.removeAttribute('align');
                } else {
                    selectedImage.setAttribute('align', align);
                    if (align === 'left') {
                        selectedImage.style.marginRight = hMargin + 'px';
                    } else if (align === 'right') {
                        selectedImage.style.marginLeft = hMargin + 'px';
                    } else {
                        // align="center" does nothing on an image: a block with
                        // auto margins, inline so it holds wherever it is shown
                        selectedImage.style.display = 'block';
                        selectedImage.style.marginLeft = 'auto';
                        selectedImage.style.marginRight = 'auto';
                    }
                }

                selectedImage.style.marginTop = vMargin + 'px';
                selectedImage.style.marginBottom = vMargin + 'px';

                updateImageContext();
                change();
            }
        });

        imageContextMenu.addEventListener('input', function(e) {
            if (! selectedImage) {
                return;
            }

            var input = e.target;
            var value = parseInt(input.value) || 0;
            var margin = input.getAttribute('data-margin');
            var size = input.getAttribute('data-size');

            if (margin === 'horizontal') {
                imageContextMenu.querySelector('[data-margin-value="horizontal"]').textContent = value + 'px';
                var align = selectedImage.getAttribute('align') || '';
                if (align === 'left') {
                    selectedImage.style.marginRight = value + 'px';
                } else if (align === 'right') {
                    selectedImage.style.marginLeft = value + 'px';
                }
                change();
            } else if (margin === 'vertical') {
                imageContextMenu.querySelector('[data-margin-value="vertical"]').textContent = value + 'px';
                selectedImage.style.marginTop = value + 'px';
                selectedImage.style.marginBottom = value + 'px';
                change();
            } else if (size && value > 0) {
                // The size lives in the attributes only, as after a drag
                selectedImage.style.removeProperty('width');
                selectedImage.style.removeProperty('height');
                if (! (selectedImage.getAttribute('style') || '').trim()) {
                    selectedImage.removeAttribute('style');
                }
                selectedImage.setAttribute(size, value);
                change();
            }
        });

        var editorContextMenu = function(e) {
            if (e.target.tagName === 'IMG' && e.target.getAttribute('tabindex') && obj.editor.getAttribute('contenteditable') === 'true') {
                e.preventDefault();
                selectedImage = e.target;

                // Fixed: viewport coordinates, never clipped by the container
                var x = e.clientX;
                var y = e.clientY;
                if (x + 240 > window.innerWidth) {
                    x = Math.max(0, window.innerWidth - 240);
                }

                imageContextMenu.style.display = 'block';
                imageContextMenu.style.left = x + 'px';
                imageContextMenu.style.top = y + 'px';

                // Above the pointer when there is no room below
                var rect = imageContextMenu.getBoundingClientRect();
                if (y + rect.height > window.innerHeight) {
                    imageContextMenu.style.top = Math.max(0, y - rect.height) + 'px';
                }

                updateImageContext();
            }
        }

        // A click outside closes the menu
        var documentMouseDown = function(e) {
            if (imageContextMenu.style.display === 'block' && ! imageContextMenu.contains(e.target)) {
                hideImageContext();
            }
        }

        document.addEventListener('mouseup', editorMouseUp);
        document.addEventListener('mousemove', editorMouseMove);
        document.addEventListener('mousedown', documentMouseDown);
        obj.editor.addEventListener('mousedown', editorMouseDown);
        obj.editor.addEventListener('dblclick', editorDblClick);
        obj.editor.addEventListener('keyup', editorKeyUp);
        obj.editor.addEventListener('keydown', editorKeyDown);
        obj.editor.addEventListener('input', editorInput);
        obj.editor.addEventListener('beforeinput', editorInput);
        obj.editor.addEventListener('dragstart', editorDragStart);
        obj.editor.addEventListener('dragenter', editorDragEnter);
        obj.editor.addEventListener('dragover', editorDragOver);
        obj.editor.addEventListener('drop', editorDrop);
        obj.editor.addEventListener('paste', editorPaste);
        obj.editor.addEventListener('focus', editorFocus);
        obj.editor.addEventListener('blur', editorBlur);
        obj.editor.addEventListener('contextmenu', editorContextMenu);
        obj.editor.addEventListener('scroll', hideImageContext);

        // HTML source view, see the code button of the toolbar
        obj.htmlTextarea = document.createElement('textarea');
        obj.htmlTextarea.className = 'jeditor-html';
        obj.htmlTextarea.style.display = 'none';
        if (obj.options.height) {
            obj.htmlTextarea.style.height = obj.options.height;
        }
        if (obj.options.maxHeight) {
            obj.htmlTextarea.style.maxHeight = obj.options.maxHeight;
        }
        obj.isHtmlMode = false;

        /**
         * Switch between the rich text and the HTML source. The source goes
         * through the same filter as the paste
         */
        obj.toggleHtml = function(state) {
            if (state === undefined) {
                state = ! obj.isHtmlMode;
            }
            if (state) {
                obj.htmlTextarea.value = obj.editor.innerHTML;
                obj.editor.style.display = 'none';
                obj.htmlTextarea.style.display = 'block';
                obj.htmlTextarea.focus();
            } else if (obj.isHtmlMode) {
                obj.editor.innerHTML = filter(obj.htmlTextarea.value, []).innerHTML;
                obj.htmlTextarea.style.display = 'none';
                obj.editor.style.display = '';
                obj.editor.focus();
                change();
            }
            obj.isHtmlMode = !! state;
        }

        // Append editor to the container
        el.appendChild(obj.editor);
        el.appendChild(obj.htmlTextarea);
        el.appendChild(attachmentsContainer);
        el.appendChild(imageContextMenu);

        // Snippet
        if (obj.options.snippet) {
            obj.appendSnippet(obj.options.snippet);
        }

        // Extensions load before the toolbar, to add items to it
        loadExtensions();

        // Add toolbar
        if (obj.options.toolbar) {
            // Default toolbar configuration
            if (Array.isArray(obj.options.toolbar)) {
                var toolbarOptions = {
                    container: true,
                    responsive: true,
                    items: obj.options.toolbar
                }
            } else if (obj.options.toolbar === true) {
                var toolbarOptions = {
                    container: true,
                    responsive: true,
                    items: [],
                }
            } else {
                var toolbarOptions = obj.options.toolbar;
            }

            // Default items
            if (! (toolbarOptions.items && toolbarOptions.items.length)) {
                toolbarOptions.items = Component.getDefaultToolbar(obj);
            }

            // Extensions add their items
            processExtensions('toolbar', toolbarOptions);

            if (obj.options.toolbarOnTop) {
                // Add class
                el.classList.add('toolbar-on-top');
                // Append to the DOM
                el.insertBefore(toolbar, el.firstChild);
            } else {
                // Add padding to the editor
                obj.editor.style.padding = '15px';
                // Append to the DOM
                el.insertBefore(toolbar, attachmentsContainer);
            }

            // Create toolbar
            Toolbar(toolbar, toolbarOptions);

            // A button does not take the focus: the commands act on the
            // selection of the editor. Not the fields of the pickers
            toolbar.addEventListener('mousedown', function(e) {
                if (! (e.target && e.target.closest && e.target.closest('input, textarea, select'))) {
                    e.preventDefault();
                }
            });

            toolbar.addEventListener('click', function() {
                if (! obj.isHtmlMode) {
                    obj.editor.focus();
                }
            })
        }

        // Upload file
        obj.file = document.createElement('input');
        obj.file.style.display = 'none';
        obj.file.type = 'file';
        obj.file.setAttribute('accept', 'image/*');
        obj.file.onchange = function() {
            obj.addFile(this.files);
        }
        el.appendChild(obj.file);

        // The images of the initial content
        enableImageInteraction();

        // Focus to the editor
        if (obj.options.focus) {
            Component.setCursor(obj.editor, obj.options.focus == 'initial' ? true : false);
        }

        // Change method
        el.change = obj.setData;

        // Global generic value handler
        el.val = function(val) {
            if (val === undefined) {
                // Data type
                var o = el.getAttribute('data-html') === 'true' ? false : true;
                return obj.getData(o);
            } else {
                obj.setData(val);
            }
        }

        el.editor = obj;

        // Onload
        if (typeof(obj.options.onload) == 'function') {
            obj.options.onload(el, obj, obj.editor);
        }

        return obj;
    });

    Component.setCursor = function(element, first) {
        element.focus();
        document.execCommand('selectAll');
        var sel = window.getSelection();
        var range = sel.getRangeAt(0);
        if (first == true) {
            var node = range.startContainer;
            var size = 0;
        } else {
            var node = range.endContainer;
            var size = node.length;
        }
        range.setStart(node, size);
        range.setEnd(node, size);
        sel.removeAllRanges();
        sel.addRange(range);
    }

    /**
     * Clear formatting: the presentation goes, the content stays (text, bold,
     * italic, underline, lists, images). Spans and fonts left with nothing are
     * unwrapped, and paragraphs and headings from a paste become the div blocks
     * of the editor
     */
    Component.clearFormatting = function(root) {
        var presentational = ['style', 'color', 'face', 'size', 'align', 'bgcolor', 'class'];
        root.querySelectorAll('*').forEach(function(e) {
            presentational.forEach(function(attr) {
                e.removeAttribute(attr);
            });
        });
        var unwrap = function(e) {
            var parent = e.parentNode;
            if (parent) {
                while (e.firstChild) {
                    parent.insertBefore(e.firstChild, e);
                }
                parent.removeChild(e);
            }
        }
        root.querySelectorAll('span, font').forEach(function(e) {
            if (! e.attributes.length) {
                unwrap(e);
            }
        });
        root.querySelectorAll('p, h1, h2, h3, h4, h5, h6').forEach(function(e) {
            var div = document.createElement('div');
            while (e.firstChild) {
                div.appendChild(e.firstChild);
            }
            e.parentNode.replaceChild(div, e);
        });
    }

    Component.getDefaultToolbar = function(obj) {

        var color = function(a,b,c) {
            if (! c.color) {
                var t = null;
                var colorPicker = Color(c, {
                    onchange: function(o, v) {
                        if (c.k === 'color') {
                            document.execCommand('foreColor', false, v);
                        } else {
                            document.execCommand('backColor', false, v);
                        }
                    }
                });
                c.color.open();
            }
        }

        // The full set: toolbar on top, not compact
        var full = obj.options.toolbarOnTop && ! obj.options.toolbarCompact;

        var items = [];

        items.push({
            content: 'undo',
            onclick: function() {
                document.execCommand('undo');
            }
        });

        items.push({
            content: 'redo',
            onclick: function() {
                document.execCommand('redo');
            }
        });

        items.push({
            type: 'divisor'
        });

        if (full) {
            items.push({
                type: 'select',
                // Name for toolbarOmit: the only item without an icon
                name: 'font_family',
                width: '140px',
                options: ['Default', 'Verdana', 'Arial', 'Courier New'],
                render: function (e) {
                    return '<span style="font-family:' + e + '">' + e + '</span>';
                },
                onchange: function (a,b,c,d,e) {
                    document.execCommand("fontName", false, d);
                }
            });

            items.push({
                type: 'select',
                content: 'format_size',
                options: ['x-small', 'small', 'medium', 'large', 'x-large'],
                render: function (e) {
                    return '<span style="font-size:' + e + '">' + e + '</span>';
                },
                onchange: function (a,b,c,d,e) {
                    //var html = `<span style="font-size: ${c}">${text}</span>`;
                    //document.execCommand('insertHtml', false, html);
                    document.execCommand("fontSize", false, parseInt(e)+1);
                    //var f = window.getSelection().anchorNode.parentNode
                    //f.removeAttribute("size");
                    //f.style.fontSize = d;
                }
            });

            items.push({
                type: 'select',
                options: ['format_align_left', 'format_align_center', 'format_align_right', 'format_align_justify'],
                render: function (e) {
                    return '<i class="material-icons">' + e + '</i>';
                },
                onchange: function (a,b,c,d,e) {
                    var options = ['JustifyLeft','justifyCenter','justifyRight','justifyFull'];
                    document.execCommand(options[e]);
                }
            });

            items.push({
                type: 'divisor'
            });

            items.push({
                content: 'format_color_text',
                k: 'color',
                onclick: color,
            });

            items.push({
                content: 'format_color_fill',
                k: 'background-color',
                onclick: color,
            });
        }

        items.push({
            content: 'format_bold',
            onclick: function(a,b,c) {
                document.execCommand('bold');

                if (document.queryCommandState("bold")) {
                    c.classList.add('selected');
                } else {
                    c.classList.remove('selected');
                }
            }
        });

        items.push({
            content: 'format_italic',
            onclick: function(a,b,c) {
                document.execCommand('italic');

                if (document.queryCommandState("italic")) {
                    c.classList.add('selected');
                } else {
                    c.classList.remove('selected');
                }
            }
        });

        items.push({
            content: 'format_underline',
            onclick: function(a,b,c) {
                document.execCommand('underline');

                if (document.queryCommandState("underline")) {
                    c.classList.add('selected');
                } else {
                    c.classList.remove('selected');
                }
            }
        });

        items.push({
            content: 'superscript',
            onclick: function(a,b,c) {
                document.execCommand('superscript');

                if (document.queryCommandState("superscript")) {
                    c.classList.add('selected');
                } else {
                    c.classList.remove('selected');
                }
            }
        });

        items.push({
            content: 'subscript',
            onclick: function(a,b,c) {
                document.execCommand('subscript');

                if (document.queryCommandState("subscript")) {
                    c.classList.add('selected');
                } else {
                    c.classList.remove('selected');
                }
            }
        });

        items.push({
            type:'divisor'
        });

        items.push({
            content: 'format_list_bulleted',
            onclick: function(a,b,c) {
                document.execCommand('insertUnorderedList');

                if (document.queryCommandState("insertUnorderedList")) {
                    c.classList.add('selected');
                } else {
                    c.classList.remove('selected');
                }
            }
        });

        items.push({
            content: 'format_list_numbered',
            onclick: function(a,b,c) {
                document.execCommand('insertOrderedList');

                if (document.queryCommandState("insertOrderedList")) {
                    c.classList.add('selected');
                } else {
                    c.classList.remove('selected');
                }
            }
        });

        items.push({
            content: 'format_indent_increase',
            onclick: function(a,b,c) {
                document.execCommand('indent', true, null);

                if (document.queryCommandState("indent")) {
                    c.classList.add('selected');
                } else {
                    c.classList.remove('selected');
                }
            }
        });

        items.push({
            content: 'format_indent_decrease',
            onclick: function(a,b,c) {
                document.execCommand('outdent');

                if (document.queryCommandState("outdent")) {
                    c.classList.add('selected');
                } else {
                    c.classList.remove('selected');
                }
            }
        });

        if (full) {
            items.push({
                type: 'divisor'
            });

            items.push({
                content: 'photo',
                onclick: function () {
                    obj.upload();
                }
            });

            if (obj.options.acceptFiles) {
                items.push({
                    content: 'attach_file',
                    onclick: function () {
                        var input = document.createElement('input');
                        input.type = 'file';
                        input.multiple = true;
                        input.style.display = 'none';
                        input.onchange = function () {
                            if (this.files && this.files.length) {
                                obj.addFile(this.files);
                            }
                            input.remove();
                        };
                        document.body.appendChild(input);
                        input.click();
                    }
                });
            }

            items.push({
                type: 'select',
                content: 'table_view',
                columns: 8,
                grid: 8,
                right: true,
                options: [
                    '0x0', '1x0', '2x0', '3x0', '4x0', '5x0', '6x0', '7x0',
                    '0x1', '1x1', '2x1', '3x1', '4x1', '5x1', '6x1', '7x1',
                    '0x2', '1x2', '2x2', '3x2', '4x2', '5x2', '6x2', '7x2',
                    '0x3', '1x3', '2x3', '3x3', '4x3', '5x3', '6x3', '7x3',
                    '0x4', '1x4', '2x4', '3x4', '4x4', '5x4', '6x4', '7x4',
                    '0x5', '1x5', '2x5', '3x5', '4x5', '5x5', '6x5', '7x5',
                    '0x6', '1x6', '2x6', '3x6', '4x6', '5x6', '6x6', '7x6',
                    '0x7', '1x7', '2x7', '3x7', '4x7', '5x7', '6x7', '7x7',
                ],
                render: function (e, item) {
                    if (item) {
                        item.onmouseover = this.onmouseover;
                        e = e.split('x');
                        item.setAttribute('data-x', e[0]);
                        item.setAttribute('data-y', e[1]);
                    }
                    var element = document.createElement('div');
                    item.style.margin = '1px';
                    item.style.border = '1px solid #ddd';
                    return element;
                },
                onmouseover: function (e) {
                    var x = parseInt(e.target.getAttribute('data-x'));
                    var y = parseInt(e.target.getAttribute('data-y'));
                    for (var i = 0; i < e.target.parentNode.children.length; i++) {
                        var element = e.target.parentNode.children[i];
                        var ex = parseInt(element.getAttribute('data-x'));
                        var ey = parseInt(element.getAttribute('data-y'));
                        if (ex <= x && ey <= y) {
                            element.style.backgroundColor = '#cae1fc';
                            element.style.borderColor = '#2977ff';
                        } else {
                            element.style.backgroundColor = '';
                            element.style.borderColor = '#ddd';
                        }
                    }
                },
                onchange: function (a, b, c) {
                    c = c.split('x');
                    var table = document.createElement('table');
                    var tbody = document.createElement('tbody');
                    for (var y = 0; y <= c[1]; y++) {
                        var tr = document.createElement('tr');
                        for (var x = 0; x <= c[0]; x++) {
                            var td = document.createElement('td');
                            // The caret can not land in an empty cell
                            td.innerHTML = '<br>';
                            tr.appendChild(td);
                        }
                        tbody.appendChild(tr);
                    }
                    table.appendChild(tbody);
                    table.setAttribute('width', '100%');
                    table.setAttribute('cellpadding', '6');
                    table.setAttribute('cellspacing', '0');
                    document.execCommand('insertHTML', false, table.outerHTML);
                }
            });

            items.push({
                type: 'divisor'
            });

            items.push({
                content: 'format_clear',
                tooltip: obj.options.formatClearTooltip || undefined,
                onclick: function() {
                    Component.clearFormatting(obj.editor);
                    obj.change();
                }
            });

            items.push({
                content: 'code',
                onclick: function(a, b, c) {
                    obj.toggleHtml();
                    c.classList.toggle('selected', obj.isHtmlMode);
                }
            });
        }

        // Items left out by their icon, and the divisors left side by side or
        // at an end
        var omit = obj.options.toolbarOmit;
        if (Array.isArray(omit) && omit.length) {
            items = items.filter(function (item) {
                return omit.indexOf(item.content || item.name) === -1;
            }).filter(function (item, i, list) {
                return item.type !== 'divisor' || (i > 0 && i < list.length - 1 && list[i - 1].type !== 'divisor');
            });
        }

        return items;
    }

    return Component;
}

export default Editor();
